"""Hill-climb the training settings against held-out views of scans whose COLMAP model is already saved.

Each trial trains a short splat per scan from the cached dataset (no video, no COLMAP) and scores
held-out PSNR and SSIM, averaged over the scans. The held-out frames are always scored at EVAL_SIDE pixels,
whatever size a trial trains at, so trials that change max_side are compared on the same pictures.

The search starts by training the starting settings REPEATS times with different seeds. Their mean is the
score to beat and twice their spread is the margin a move must win by, so the search does not chase noise.
Settings that win move the search; see search.py. After the search, the starting settings and the best
settings each train for the full step count on the first scan, so the result says whether a gain found on
short runs holds at full length.

State is saved to S3 after every trial, so a Spot reclaim or a timeout resumes where it stopped
(submit the same --run again with the same settings; a resume with different scans, steps, ceiling or seed
is refused). Everything lands under work/hillclimb/<run>/:

  state.json    the record of the run, with everything a write-up needs: the search space and rules, the
                environment of each attempt, each scan's views and points, the measured noise, a timestamped
                log of every step, and every trial (settings, pass and step size, score, held-out PSNR and
                SSIM, Gaussians, seconds)
  result.json   baseline against best, the settings as environment variables, the confirmation runs
  scene.ply     the confirmation splat trained with the best settings

Runs as a Batch job with the pipeline's job definition and the command overridden (see
splat/scripts/hillclimb.py):

  python -m splat_pipeline.hillclimb --bucket B --run NAME --scans id1,id2
"""

import argparse
import gc
import json
import shutil
import sys
import time
import traceback
from collections.abc import Callable
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path

from .config import TrainConfig
from .frames import PipelineError
from .search import KNOBS, HillClimber, Knob, config_key, default_config, objective
from .status import json_safe

MIN_MARGIN = 0.05  # the margin never drops below this, however steady the repeated runs were
REPEATS = 3  # runs of the starting settings that measure the noise
START_DELTA = 0.25  # first step size, as a share of each knob's range (see search.py)
MIN_DELTA = 0.05  # the search ends when the step size halves below this
SSIM_WEIGHT = 10.0  # score = PSNR + SSIM_WEIGHT x SSIM
EVAL_SIDE = 960  # longest side, in pixels, of the held-out frames every trial is scored on
HELD_OUT_EVERY = 8  # dataset.load_scene's holdout_every
CONFIRM_GRACE_MINUTES = 25  # confirmation runs may start this long after the search budget ends


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def log(meta: dict, kind: str, message: str) -> None:
    """One line of the run's story: printed for the job log and kept in state.json for the write-up."""
    meta["events"].append({"at": now(), "kind": kind, "message": message})
    print(f"[{kind}] {message}", flush=True)


class S3Store:
    """The run's files under work/hillclimb/<run>/ in the bucket."""

    def __init__(self, s3, bucket: str, prefix: str):
        self.s3, self.bucket, self.prefix = s3, bucket, prefix

    def load(self, name: str) -> dict | None:
        from botocore.exceptions import ClientError

        try:
            return json.loads(self.s3.get_object(Bucket=self.bucket, Key=f"{self.prefix}/{name}")["Body"].read())
        except ClientError as error:
            if error.response["Error"]["Code"] in ("404", "NoSuchKey"):
                return None
            raise

    def save(self, name: str, body: dict) -> None:
        self.s3.put_object(
            Bucket=self.bucket,
            Key=f"{self.prefix}/{name}",
            Body=json.dumps(json_safe(body), indent=2, allow_nan=False).encode(),
            ContentType="application/json",
        )

    def upload(self, path: Path, name: str) -> None:
        self.s3.upload_file(str(path), self.bucket, f"{self.prefix}/{name}")


def fetch_dataset(s3, bucket: str, scan_id: str, work: Path) -> Path:
    from .run_job import object_exists, unpack

    for key in (f"work/{scan_id}/dataset.tar", f"scans/{scan_id}/work/dataset.tar"):
        if object_exists(s3, bucket, key):
            archive = work / f"{scan_id}.tar"
            s3.download_file(bucket, key, str(archive))
            target = work / scan_id
            unpack(archive, target)
            archive.unlink()
            return target
    raise PipelineError(f"{scan_id} has no saved dataset. Run the scan through the pipeline first.")


def env_overrides(values: dict) -> dict[str, str]:
    """Searched settings that differ from the defaults, named as the job's environment variables."""
    return TrainConfig().with_values(values).env_overrides()


class Trainer:
    """Trains from saved datasets. Holds each scan's scene at the size being trained and at EVAL_SIDE, so a
    trial that keeps `max_side` does not reload it and every trial is scored on the same held-out frames."""

    def __init__(self, datasets: dict[str, Path], eval_side: int = EVAL_SIDE):
        from . import train
        from .dataset import load_scene

        self.train, self.load_scene, self.datasets, self.eval_side = train, load_scene, datasets, eval_side
        self.scenes: dict[tuple[str, int], object] = {}

    def scene(self, scan_id: str, max_side: int):
        if (scan_id, max_side) not in self.scenes:
            for key in [key for key in self.scenes if key[0] == scan_id and key[1] != self.eval_side]:
                del self.scenes[key]
            self.scenes[(scan_id, max_side)] = self.load_scene(self.datasets[scan_id], max_side, HELD_OUT_EVERY)
        return self.scenes[(scan_id, max_side)]

    def describe(self, scan_id: str) -> dict:
        scene = self.scene(scan_id, self.eval_side)
        return {"train_views": len(scene.train), "val_views": len(scene.val), "points": len(scene.points)}

    def run(self, scan_id: str, config: TrainConfig, steps: int, output: Path, quick: bool, metric: bool = False) -> dict:
        import torch

        try:
            return self.train.train(
                self.datasets[scan_id], output, steps, metric=metric, config=config,
                scene=self.scene(scan_id, config.max_side), quick=quick,
                score_views=self.scene(scan_id, self.eval_side).val,
            )
        finally:
            gc.collect()
            torch.cuda.empty_cache()


def trial(trainer, scans: list[str], values: dict, steps: int, work: Path, seed: int) -> tuple[float | None, dict]:
    """Score one set of settings across the scans. (None, detail) when any scan fails to train or score."""
    config = TrainConfig(early_stop=False, seed=seed).with_values(values)
    results = {}
    for scan_id in scans:
        try:
            result = trainer.run(scan_id, config, steps, work / "trial", quick=True)
        except PipelineError as error:
            return None, {"error": str(error), "scan": scan_id}
        except Exception as error:  # noqa: BLE001 - an out-of-memory setting is a result, not a reason to stop
            if "out of memory" not in str(error).lower():
                raise
            return None, {"error": "out of GPU memory", "scan": scan_id}
        if result.get("val_psnr") is None or result.get("val_ssim") is None:
            return None, {"error": "no held-out views to score", "scan": scan_id}
        results[scan_id] = result
    psnr = sum(item["val_psnr"] for item in results.values()) / len(results)
    ssim = sum(item["val_ssim"] for item in results.values()) / len(results)
    detail = {
        "val_psnr": round(psnr, 3),
        "val_ssim": round(ssim, 4),
        "gaussians": max(item["gaussians"] for item in results.values()),
        "capped_at_step": max((item.get("capped_at_step") or 0 for item in results.values()), default=0) or None,
        "train_seconds": sum(item["train_seconds"] for item in results.values()),
        "per_scan": {scan_id: {"val_psnr": item["val_psnr"], "val_ssim": item["val_ssim"]} for scan_id, item in results.items()},
    }
    return objective(psnr, ssim, SSIM_WEIGHT), detail


def confirm(trainer, scan_id: str, values: dict, steps: int, output: Path, seed: int) -> dict:
    config = TrainConfig(early_stop=False, seed=seed).with_values(values)
    result = trainer.run(scan_id, config, steps, output, quick=False)
    result.pop("curve", None)
    result["config"] = asdict(config)
    return result


def environment() -> dict:
    """What the numbers were measured on, so a write-up can say it."""
    import torch

    try:
        import gsplat

        gsplat_version = gsplat.__version__
    except Exception:  # noqa: BLE001 - a version string is not worth losing the run over
        gsplat_version = None
    return {
        "at": now(),
        "gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
        "torch": torch.__version__,
        "gsplat": gsplat_version,
    }


def bounded_knobs(max_gaussians: int) -> tuple[Knob, ...]:
    """The search space with the Gaussian count held under a ceiling, so quality is not bought with file size.
    0 means no ceiling beyond the knob's own range."""
    if not max_gaussians:
        return KNOBS
    return tuple(
        Knob(knob.name, knob.default, knob.low, min(knob.high, max_gaussians), knob.scale, knob.integer)
        if knob.name == "max_gaussians"
        else knob
        for knob in KNOBS
    )


def check_ceiling(max_gaussians: int) -> int:
    """argparse type for --max-gaussians: 0, or at least the starting cap so the defaults are inside the range."""
    value = int(max_gaussians)
    default = TrainConfig().max_gaussians
    if value != 0 and value < default:
        raise argparse.ArgumentTypeError(f"must be 0 (no ceiling) or at least {default:,}, the starting cap")
    return value


@dataclass(frozen=True)
class Settings:
    run: str
    scans: tuple[str, ...]
    steps: int = 6000
    final_steps: int = 15000
    max_trials: int = 60
    budget_minutes: float = 75
    max_gaussians: int = 2_000_000
    seed: int = 0
    repeats: int = REPEATS

    def fingerprint(self, knobs: tuple[Knob, ...]) -> dict:
        """What must match for a saved run to be resumed: anything that changes what a score means."""
        return {
            "scans": list(self.scans), "steps": self.steps, "max_gaussians_ceiling": self.max_gaussians,
            "seed": self.seed, "repeats": self.repeats, "eval_side": EVAL_SIDE, "held_out_every": HELD_OUT_EVERY,
            "ssim_weight": SSIM_WEIGHT, "knobs": [knob.name for knob in knobs],
        }


def run_search(
    settings: Settings,
    store,
    trainer,
    work: Path,
    environment_info: dict | None = None,
    clock: Callable[[], float] = time.time,
) -> dict:
    """The whole run: noise, search, confirmation. Saves state after every training run; returns the report.

    Raises PipelineError when the run cannot go on (a mismatched resume, scans without held-out frames, the
    starting settings failing to train).
    """
    scans = list(settings.scans)
    deadline = clock() + settings.budget_minutes * 60
    knobs = bounded_knobs(settings.max_gaussians)
    fingerprint = settings.fingerprint(knobs)
    saved = store.load("state.json")
    if saved is not None and saved.get("fingerprint") != fingerprint:
        old = saved.get("fingerprint") or {}
        differing = sorted(key for key in fingerprint if old.get(key) != fingerprint[key])
        raise PipelineError(
            f"Run {settings.run} was saved with different settings ({', '.join(differing)}). Use a new --run name."
        )
    saved = saved or {}
    climber = HillClimber(knobs, seed=settings.seed, delta=START_DELTA, min_delta=MIN_DELTA, margin=MIN_MARGIN, state=saved.get("climber"))
    scan_info = saved.get("scan_info") or {scan_id: trainer.describe(scan_id) for scan_id in scans}
    meta = {
        "run": settings.run,
        "fingerprint": fingerprint,
        "scans": scans,
        "steps": settings.steps,
        "final_steps": settings.final_steps,
        "max_gaussians_ceiling": settings.max_gaussians,
        "search": {
            "seed": settings.seed, "start_step": START_DELTA, "min_step": MIN_DELTA, "min_margin": MIN_MARGIN,
            "repeats": settings.repeats, "ssim_weight": SSIM_WEIGHT, "budget_minutes": settings.budget_minutes,
            "max_trials": settings.max_trials,
        },
        "knobs": [
            {"name": knob.name, "default": knob.default, "low": knob.low, "high": knob.high, "scale": knob.scale, "integer": knob.integer}
            for knob in knobs
        ],
        "held_out_every": HELD_OUT_EVERY,
        "eval_side": EVAL_SIDE,
        # One entry per attempt: a resumed run may land on a different GPU.
        "environments": [*saved.get("environments", []), environment_info or {}],
        "scan_info": scan_info,
        "start_runs": saved.get("start_runs", []),
        "noise": saved.get("noise"),
        "search_ended": saved.get("search_ended"),
        "confirm": saved.get("confirm", {}),
        "events": saved.get("events", []),
    }

    def save() -> None:
        store.save("state.json", {**meta, "climber": climber.state()})

    # Resuming keeps the earlier log and adds to it, so one run reads as one story.
    if saved:
        log(meta, "resume", f"{len(climber.trials)} trials already done" + (", search finished" if meta["search_ended"] else ""))
    else:
        log(meta, "start", f"starting on {', '.join(scans)}")
    empty = [scan_id for scan_id in scans if not scan_info[scan_id]["val_views"]]
    if empty:
        raise PipelineError(f"{', '.join(empty)} has no held-out frames to score (fewer than {HELD_OUT_EVERY} frames).")

    if not meta["search_ended"]:
        if climber.best is None:
            runs = meta["start_runs"]
            while len(runs) < settings.repeats:
                index = len(runs)
                started = clock()
                score, detail = trial(trainer, scans, default_config(), settings.steps, work, seed=settings.seed + index)
                runs.append({"score": score, "seed": settings.seed + index, **detail, "wall_seconds": round(clock() - started)})
                shown = "failed" if score is None else f"psnr {detail['val_psnr']} ssim {detail['val_ssim']} score {score:.3f}"
                log(meta, "noise", f"starting settings, run {index + 1} of {settings.repeats} (seed {settings.seed + index}): {shown}")
                if score is None:
                    save()
                    raise PipelineError(f"The starting settings failed to train: {detail.get('error')}")
                save()
            margin = climber.start([run["score"] for run in runs], [{key: value for key, value in run.items() if key != "score"} for run in runs], MIN_MARGIN)
            scores = [run["score"] for run in runs]
            meta["noise"] = {"scores": scores, "mean": climber.best_score, "spread": round(max(scores) - min(scores), 4), "margin": margin}
            log(meta, "noise", f"starting score {climber.best_score:.3f}, runs spread {max(scores) - min(scores):.3f}: a move must win by {margin:.3f}")
            save()

        passes, delta = climber.passes, climber.delta
        while len(climber.trials) < settings.max_trials and clock() < deadline:
            proposal = climber.next_trial()
            if proposal is None:
                break
            values, label = proposal
            if (climber.passes, climber.delta) != (passes, delta):
                log(meta, "pass", f"pass {climber.passes} at step size {climber.delta:g}" + (" (halved: the last pass found nothing)" if climber.delta < delta else ""))
                passes, delta = climber.passes, climber.delta
            started = clock()
            score, detail = trial(trainer, scans, values, settings.steps, work, seed=settings.seed)
            won = climber.record(
                values, label, score,
                {**detail, "pass": climber.passes, "step_size": climber.delta, "wall_seconds": round(clock() - started)},
            )
            shown = "failed" if score is None else f"psnr {detail['val_psnr']} ssim {detail['val_ssim']} score {score:.3f}"
            log(meta, "trial", f"{len(climber.trials)}: {label}: {shown}{'  <- new best' if won else ''}")
            save()

        meta["search_ended"] = (
            "the search converged" if climber.finished
            else "the trial limit was reached" if len(climber.trials) >= settings.max_trials
            else "the time budget ran out"
        )
        log(meta, "search-ended", f"{meta['search_ended']} after {len(climber.trials)} trials")
        save()

    report = {
        **meta,
        "trials": len(climber.trials),
        "finished": climber.finished,
        "ended_because": meta["search_ended"],
        "margin": climber.margin,
        "baseline": meta["noise"],
        "best": climber.best,
        "best_score": climber.best_score if climber.best else None,
        "best_env": env_overrides(climber.best) if climber.best else None,
    }
    if climber.best and settings.final_steps > 0:
        first = scans[0]
        out = work / "confirm"
        same = config_key(climber.best) == config_key(default_config())
        for name, values in (("baseline", default_config()), ("best", climber.best)):
            if name in meta["confirm"] or (name == "best" and same):
                continue
            if clock() > deadline + CONFIRM_GRACE_MINUTES * 60:
                log(meta, "confirm", f"no time left to confirm the {name} settings")
                break
            log(meta, "confirm", f"training the {name} settings for {settings.final_steps:,} steps on {first}")
            meta["confirm"][name] = confirm(trainer, first, values, settings.final_steps, out / name, seed=settings.seed)
            if name == "best" and (out / name / "scene.ply").exists():
                store.upload(out / name / "scene.ply", "scene.ply")
            save()
        if same and "baseline" in meta["confirm"]:
            log(meta, "confirm", "the best settings are the defaults, so the baseline run stands for both")
            meta["confirm"]["best"] = meta["confirm"]["baseline"]
        for name, result in meta["confirm"].items():
            report[f"confirm_{name}"] = result
    log(meta, "done", "wrote result.json")
    report["events"] = meta["events"]
    save()
    store.save("result.json", report)
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Hill-climb the training settings on saved scans.")
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--run", required=True, help="Name of the search; reuse it to resume.")
    parser.add_argument("--scans", required=True, help="Comma-separated scan ids with a saved dataset.")
    parser.add_argument("--steps", type=int, default=6000, help="Steps per trial.")
    parser.add_argument("--final-steps", type=int, default=15000, help="Steps for the confirmation runs; 0 skips them.")
    parser.add_argument("--max-trials", type=int, default=60)
    parser.add_argument("--budget-minutes", type=float, default=75, help="Stop searching after this long, then confirm.")
    parser.add_argument("--max-gaussians", type=check_ceiling, default=2_000_000, help="Ceiling for the Gaussian count the search may try; 0 for none.")
    parser.add_argument("--repeats", type=int, default=REPEATS, help="Runs of the starting settings that measure the noise.")
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--workdir", type=Path, default=Path("/work"))
    args = parser.parse_args()

    import boto3

    settings = Settings(
        run=args.run, scans=tuple(item.strip() for item in args.scans.split(",") if item.strip()), steps=args.steps,
        final_steps=args.final_steps, max_trials=args.max_trials, budget_minutes=args.budget_minutes,
        max_gaussians=args.max_gaussians, seed=args.seed, repeats=max(1, args.repeats),
    )
    s3 = boto3.client("s3")
    work = args.workdir / f"hillclimb-{args.run}"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    try:
        datasets = {scan_id: fetch_dataset(s3, args.bucket, scan_id, work) for scan_id in settings.scans}
        report = run_search(settings, S3Store(s3, args.bucket, f"work/hillclimb/{args.run}"), Trainer(datasets), work, environment())
        print(json.dumps(json_safe(report), indent=2))
        return 0
    except PipelineError as error:
        print(f"{args.run}: {error}", file=sys.stderr)
        return 3
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        return 1
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
