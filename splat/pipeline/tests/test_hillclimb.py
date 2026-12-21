import argparse
import json
from pathlib import Path

import pytest

from splat_pipeline.frames import PipelineError
from splat_pipeline.hillclimb import KNOBS, MIN_MARGIN, Settings, bounded_knobs, check_ceiling, run_search, trial
from splat_pipeline.search import default_config


class Store:
    """In-memory stand-in for the run's S3 prefix; round-trips through JSON as S3 would."""

    def __init__(self):
        self.files: dict[str, str] = {}
        self.uploads: list[str] = []

    def load(self, name):
        return json.loads(self.files[name]) if name in self.files else None

    def save(self, name, body):
        self.files[name] = json.dumps(body, allow_nan=False)

    def upload(self, path, name):
        assert Path(path).exists()
        self.uploads.append(name)


class Stop(Exception):
    """Stands in for a Spot reclaim part way through the job."""


class FakeTrainer:
    """Scores settings with a smooth function of ssim_lambda plus a little seed-dependent noise."""

    def __init__(self, val_views=3, fail_after=None, fail_start=False, flat=False):
        self.val_views, self.fail_after, self.fail_start, self.flat = val_views, fail_after, fail_start, flat
        self.calls: list[tuple] = []

    def describe(self, scan_id):
        return {"train_views": 20, "val_views": self.val_views, "points": 1000}

    def run(self, scan_id, config, steps, output, quick, metric=False):
        if self.fail_after is not None and len(self.calls) >= self.fail_after:
            raise Stop()
        self.calls.append((scan_id, config, steps, quick))
        if self.fail_start:
            raise PipelineError("Training diverged.")
        gain = 0.0 if self.flat else 6.0 * min(config.ssim_lambda, 0.4)
        psnr = 25.0 + gain + 0.01 * (config.seed or 0)
        result = {"val_psnr": psnr if self.val_views else None, "val_ssim": 0.8 if self.val_views else None,
                  "gaussians": 400_000, "train_seconds": 1, "capped_at_step": None}
        if not quick:
            output.mkdir(parents=True, exist_ok=True)
            (output / "scene.ply").write_bytes(b"ply")
            result.update(curve=[], splat_bytes=3)
        return result


def settings(**changes):
    base = dict(run="test", scans=("a", "b"), steps=100, final_steps=200, max_trials=14, budget_minutes=60, seed=0, repeats=3)
    return Settings(**{**base, **changes})


def test_noise_runs_set_the_score_to_beat_and_the_margin(tmp_path):
    store, trainer = Store(), FakeTrainer()
    report = run_search(settings(), store, trainer, tmp_path, clock=lambda: 0.0)
    start = report["noise"]["scores"]
    assert len(start) == 3 and start[0] < start[1] < start[2]  # seeds 0, 1, 2
    assert report["noise"]["margin"] == pytest.approx(max(MIN_MARGIN, 2 * 0.01))
    seeds = [call[1].seed for call in trainer.calls if call[3]]
    assert seeds[:6] == [0, 0, 1, 1, 2, 2] and set(seeds[6:]) == {0}  # trials all share the first seed
    assert report["best"]["ssim_lambda"] > 0.2
    assert report["best_env"]["SSIM_LAMBDA"] == str(report["best"]["ssim_lambda"])
    assert report["confirm_baseline"]["config"]["ssim_lambda"] == 0.2
    assert report["confirm_best"]["config"]["ssim_lambda"] == report["best"]["ssim_lambda"]
    assert store.uploads == ["scene.ply"]
    assert json.loads(store.files["result.json"])["trials"] == report["trials"]


def trial_labels(store):
    return [trial["label"] for trial in store.load("state.json")["climber"]["trials"]]


def test_a_resumed_run_makes_the_same_moves_as_an_uninterrupted_one(tmp_path):
    whole_store = Store()
    whole = run_search(settings(final_steps=0), whole_store, FakeTrainer(), tmp_path, clock=lambda: 0.0)

    store = Store()
    with pytest.raises(Stop):
        run_search(settings(final_steps=0), store, FakeTrainer(fail_after=15), tmp_path, clock=lambda: 0.0)
    resumed = run_search(settings(final_steps=0), store, FakeTrainer(), tmp_path, clock=lambda: 0.0, environment_info={"gpu": "second"})

    assert trial_labels(store) == trial_labels(whole_store)  # the move order survives the restart
    assert resumed["best"] == whole["best"]
    assert [event["kind"] for event in resumed["events"]].count("resume") == 1
    assert len(resumed["environments"]) == 2 and resumed["environments"][1] == {"gpu": "second"}


def test_resume_mid_noise_runs_keeps_the_runs_already_done(tmp_path):
    store = Store()
    with pytest.raises(Stop):
        run_search(settings(), store, FakeTrainer(fail_after=3), tmp_path, clock=lambda: 0.0)
    assert len(store.load("state.json")["start_runs"]) == 1
    trainer = FakeTrainer()
    report = run_search(settings(), store, trainer, tmp_path, clock=lambda: 0.0)
    assert [call[1].seed for call in trainer.calls[:4]] == [1, 1, 2, 2]
    assert len(report["noise"]["scores"]) == 3


def test_a_resume_with_different_settings_is_refused(tmp_path):
    store = Store()
    run_search(settings(final_steps=0), store, FakeTrainer(), tmp_path, clock=lambda: 0.0)
    with pytest.raises(PipelineError, match="steps"):
        run_search(settings(final_steps=0, steps=500), store, FakeTrainer(), tmp_path, clock=lambda: 0.0)
    with pytest.raises(PipelineError, match="scans"):
        run_search(settings(final_steps=0, scans=("a",)), store, FakeTrainer(), tmp_path, clock=lambda: 0.0)


def searched_calls():
    trainer = FakeTrainer()
    run_search(settings(final_steps=0), Store(), trainer, Path("/tmp"), clock=lambda: 0.0)
    return len(trainer.calls)


def test_a_finished_search_goes_straight_to_confirmation_on_resume(tmp_path):
    store = Store()
    with pytest.raises(Stop):
        run_search(settings(), store, FakeTrainer(fail_after=searched_calls()), tmp_path, clock=lambda: 0.0)
    saved = store.load("state.json")
    assert saved["search_ended"] and saved["confirm"] == {}
    trainer = FakeTrainer()
    report = run_search(settings(), store, trainer, tmp_path, clock=lambda: 0.0)
    assert [call[3] for call in trainer.calls] == [False, False]  # the two confirmation runs, no more trials
    assert report["trials"] == len(saved["climber"]["trials"])


def test_a_crash_during_confirmation_keeps_the_finished_baseline(tmp_path):
    store = Store()
    with pytest.raises(Stop):
        run_search(settings(), store, FakeTrainer(fail_after=searched_calls() + 1), tmp_path, clock=lambda: 0.0)
    saved = store.load("state.json")
    assert saved["search_ended"] and list(saved["confirm"]) == ["baseline"]
    trainer = FakeTrainer()
    report = run_search(settings(), store, trainer, tmp_path, clock=lambda: 0.0)
    assert len(trainer.calls) == 1 and trainer.calls[0][1].ssim_lambda == report["best"]["ssim_lambda"]
    assert "confirm_baseline" in report and "confirm_best" in report


def test_starting_settings_that_fail_stop_the_run(tmp_path):
    store = Store()
    with pytest.raises(PipelineError, match="starting settings failed"):
        run_search(settings(), store, FakeTrainer(fail_start=True), tmp_path, clock=lambda: 0.0)
    assert store.load("state.json")["start_runs"][0]["score"] is None


def test_when_nothing_beats_the_defaults_one_confirmation_run_stands_for_both(tmp_path):
    trainer = FakeTrainer(flat=True)
    report = run_search(settings(max_trials=500), Store(), trainer, tmp_path, clock=lambda: 0.0)
    assert report["finished"] and report["best"] == default_config()
    assert sum(1 for call in trainer.calls if not call[3]) == 1
    assert report["confirm_best"] == report["confirm_baseline"]


def test_scans_without_held_out_frames_are_refused_before_training(tmp_path):
    trainer = FakeTrainer(val_views=0)
    with pytest.raises(PipelineError, match="no held-out frames"):
        run_search(settings(), Store(), trainer, tmp_path, clock=lambda: 0.0)
    assert trainer.calls == []


def test_a_trial_with_nothing_to_score_fails_instead_of_crashing(tmp_path):
    score, detail = trial(FakeTrainer(val_views=0), ["a"], default_config(), 100, tmp_path, seed=0)
    assert score is None and "held-out" in detail["error"]


def test_the_time_budget_ends_the_search(tmp_path):
    ticks = iter(range(0, 10_000, 600))  # each call to the clock is 10 minutes later
    report = run_search(settings(budget_minutes=60, max_trials=60, final_steps=0), Store(), FakeTrainer(), tmp_path, clock=lambda: next(ticks))
    assert report["ended_because"] == "the time budget ran out"


def test_ceiling_validation():
    assert check_ceiling("0") == 0 and check_ceiling("2000000") == 2_000_000
    with pytest.raises(argparse.ArgumentTypeError):
        check_ceiling("200000")
    assert bounded_knobs(0) == KNOBS
    capped = {knob.name: knob for knob in bounded_knobs(1_000_000)}["max_gaussians"]
    assert capped.high == 1_000_000 and capped.low < capped.default <= capped.high


def test_the_search_skips_settings_that_do_nothing():
    names = {knob.name for knob in KNOBS}
    assert "reset_every" not in names and "refine_stop" not in names
