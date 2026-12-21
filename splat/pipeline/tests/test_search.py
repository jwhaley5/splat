import json
import math

from splat_pipeline.config import TrainConfig
from splat_pipeline.search import KNOBS, KNOBS_BY_NAME, HillClimber, config_key, default_config, objective


def test_knob_defaults_match_the_training_defaults():
    # The first trial must be today's behaviour, or the baseline the search starts from is not the real one.
    assert default_config() == {name: getattr(TrainConfig(), name) for name in default_config()}


def test_every_knob_is_a_training_setting_inside_its_bounds():
    config_fields = TrainConfig.__dataclass_fields__
    for knob in KNOBS:
        assert knob.name in config_fields
        if knob.scale != "bool":
            assert knob.low <= knob.default <= knob.high


def test_log_knobs_move_by_a_factor_and_stay_in_bounds():
    knob = KNOBS_BY_NAME["means_lr"]
    up = knob.move(knob.default, +1, 0.25)
    down = knob.move(knob.default, -1, 0.25)
    assert down < knob.default < up
    assert math.isclose(up / knob.default, knob.default / down, rel_tol=0.01)
    assert knob.move(knob.high, +1, 0.25) == knob.high


def test_integer_and_bool_knobs():
    assert isinstance(KNOBS_BY_NAME["max_gaussians"].move(500_000, +1, 0.25), int)
    assert KNOBS_BY_NAME["absgrad"].move(False, +1, 0.25) is True


def test_a_knob_at_its_floor_does_not_move_down():
    knob = KNOBS_BY_NAME["opacity_reg"]
    assert knob.move(0.0, -1, 0.25) == 0.0


def test_objective_rewards_both_psnr_and_ssim():
    assert objective(25.0, 0.8) > objective(25.0, 0.7)
    assert objective(26.0, 0.7) > objective(25.0, 0.7)
    assert objective(None, 0.8) == float("-inf")


def run_search(score, **options):
    """Drive the climber with `score(config)` until it ends. Returns the climber and the trial count."""
    climber = HillClimber(**options)
    trials = 0
    while (proposal := climber.next_trial()) is not None and trials < 2000:
        config, label = proposal
        climber.record(config, label, score(config))
        trials += 1
    return climber, trials


def test_first_trial_is_the_default_settings():
    climber = HillClimber()
    config, label = climber.next_trial()
    assert config == default_config() and label == "start"


def test_climbs_to_the_peak_of_a_smooth_score():
    knobs = tuple(k for k in KNOBS if k.name in ("ssim_lambda", "grow_grad2d", "max_gaussians"))
    target = {"ssim_lambda": 0.35, "grow_grad2d": 0.0004, "max_gaussians": 1_500_000}

    def score(config):
        return -sum(
            (knobs_by[name].to_unit(config[name]) - knobs_by[name].to_unit(want)) ** 2 for name, want in target.items()
        )

    knobs_by = {k.name: k for k in knobs}
    climber, _ = run_search(score, knobs=knobs, margin=1e-4, min_delta=0.02)
    assert climber.best_score > score(default_config()) + 0.02
    for name, want in target.items():
        assert abs(knobs_by[name].to_unit(climber.best[name]) - knobs_by[name].to_unit(want)) < 0.08


def test_stops_when_nothing_improves_and_never_repeats_settings():
    climber, trials = run_search(lambda config: 1.0, margin=0.05, min_delta=0.1)
    assert climber.finished
    assert climber.best == default_config()
    keys = [config_key(trial["config"]) for trial in climber.trials]
    assert len(keys) == len(set(keys)) == trials


def test_a_gain_inside_the_noise_margin_is_not_followed():
    climber = HillClimber(margin=0.1)
    config, label = climber.next_trial()
    climber.record(config, label, 20.0)
    moved, move_label = climber.next_trial()
    assert not climber.record(moved, move_label, 20.05)
    assert climber.best == default_config()


def test_failed_trials_are_remembered_and_never_win():
    climber = HillClimber()
    config, label = climber.next_trial()
    climber.record(config, label, 20.0)
    moved, move_label = climber.next_trial()
    assert not climber.record(moved, move_label, None)
    assert climber.best == default_config()
    assert climber.scores[config_key(moved)] == float("-inf")


def test_state_round_trips_through_json_and_resumes_the_same_search():
    def score(config):
        return -abs(config["ssim_lambda"] - 0.3)

    first = HillClimber(seed=3, margin=1e-4)
    for _ in range(7):
        config, label = first.next_trial()
        first.record(config, label, score(config))
    state = json.loads(json.dumps(first.state(), allow_nan=False))

    resumed = HillClimber(seed=3, margin=1e-4, state=state)
    assert resumed.best == first.best and resumed.delta == first.delta
    assert resumed.next_trial() == first.next_trial()


def test_train_config_reads_environment_overrides(monkeypatch):
    monkeypatch.setenv("TRAIN_MAX_SIDE", "1280")
    monkeypatch.setenv("GROW_GRAD2D", "0.0004")
    monkeypatch.setenv("ABSGRAD", "1")
    monkeypatch.setenv("EARLY_STOP", "0")
    config = TrainConfig.from_env()
    assert (config.max_side, config.grow_grad2d, config.absgrad, config.early_stop) == (1280, 0.0004, True, False)
    assert config.max_gaussians == 500_000


def test_with_values_ignores_unknown_keys():
    assert TrainConfig().with_values({"ssim_lambda": 0.3, "nope": 1}).ssim_lambda == 0.3


def test_start_takes_the_mean_as_the_score_to_beat_and_twice_the_spread_as_the_margin():
    climber = HillClimber(margin=0.05)
    margin = climber.start([30.0, 30.4, 29.8], [{}, {}, {}], min_margin=0.05)
    assert climber.best == default_config()
    assert math.isclose(climber.best_score, 30.0666, rel_tol=1e-4)
    assert math.isclose(margin, 2 * 0.3055, rel_tol=1e-3) and climber.margin == margin
    assert [trial["accepted"] for trial in climber.trials] == [False, False, True]
    moved, label = climber.next_trial()
    assert not climber.record(moved, label, 30.5)  # +0.43 is inside the measured noise
    resumed = HillClimber(state=json.loads(json.dumps(climber.state())))
    assert resumed.margin == margin


def test_start_with_a_failed_run_gives_no_base():
    climber = HillClimber()
    assert climber.start([30.0, None], [{}, {}]) is None
    assert climber.best is None
