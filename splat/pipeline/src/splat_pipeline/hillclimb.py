"""Hill-climb the training settings against held-out views of scans whose COLMAP model is already saved.

Each trial trains a short splat per scan from the cached dataset (no video, no COLMAP) and scores
held-out PSNR and SSIM, averaged over the scans. Settings that win move the search; see search.py.
After the search, the starting settings and the best settings each train for the full step count on the
first scan, so the result says whether a gain found on short runs holds at production length.

State is saved to S3 after every trial, so a Spot reclaim or a timeout resumes where it stopped
(submit the same --run again). Everything lands under work/hillclimb/<run>/:

  state.json    every trial: settings, score, held-out PSNR and SSIM, Gaussians, seconds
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
from dataclasses import asdict
from pathlib import Path

import boto3
from botocore.exceptions import ClientError

from .config import TrainConfig
from .frames import PipelineError
from .run_job import object_exists, unpack
from .search import KNOBS, HillClimber, Knob, config_key, default_config, objective
from .status import json_safe

NOISE_DB = 0.05  # a gain smaller than this is treated as run-to-run noise


def put_json(s3, bucket: str, key: str, body: dict) -> None:
    s3.put_object(
        Bucket=bucket,
        Key=key,
        Body=json.dumps(json_safe(body), indent=2, allow_nan=False).encode(),
        ContentType="application/json",
    )


def load_json(s3, bucket: str, key: str) -> dict | None:
    try:
        return json.loads(s3.get_object(Bucket=bucket, Key=key)["Body"].read())
    except ClientError as error:
        if error.response["Error"]["Code"] in ("404", "NoSuchKey"):
            return None
        raise


def fetch_dataset(s3, bucket: str, scan_id: str, work: Path) -> Path:
    for key in (f"work/{scan_id}/dataset.tar", f"scans/{scan_id}/work/dataset.tar"):
        if object_exists(s3, bucket, key):
            archive = work / f"{scan_id}.tar"
            s3.download_file(bucket, key, str(archive))
            target = work / scan_id
            unpack(archive, target)
            archive.unlink()
            return target
    raise PipelineError(f"{scan_id} has no saved dataset. Run the scan through the pipeline first.")


def env_overrides(config: dict) -> dict[str, str]:
    """The settings that differ from the defaults, named as the job's environment variables."""
    names = {"max_side": "TRAIN_MAX_SIDE"}
    result = {}
    for key, value in config.items():
        if value != default_config()[key]:
            result[names.get(key, key.upper())] = ("1" if value else "0") if isinstance(value, bool) else str(value)
    return result


class Trainer:
    """Trains from saved datasets, holding on to each scene so a trial that keeps `max_side` does not reload it."""

    def __init__(self, datasets: dict[str, Path]):
        from . import train
        from .dataset import load_scene

        self.train, self.load_scene, self.datasets = train, load_scene, datasets
        self.scenes: dict[str, tuple[int, object]] = {}

    def scene(self, scan_id: str, max_side: int):
        cached = self.scenes.get(scan_id)
        if cached is None or cached[0] != max_side:
            self.scenes.pop(scan_id, None)
            self.scenes[scan_id] = (max_side, self.load_scene(self.datasets[scan_id], max_side))
        return self.scenes[scan_id][1]

    def run(self, scan_id: str, config: TrainConfig, steps: int, output: Path, quick: bool, metric: bool = False) -> dict:
        import torch

        try:
            return self.train.train(
                self.datasets[scan_id], output, steps, metric=metric, config=config,
                scene=self.scene(scan_id, config.max_side), quick=quick,
            )
        finally:
            gc.collect()
            torch.cuda.empty_cache()


def trial(trainer: Trainer, scans: list[str], values: dict, steps: int, work: Path) -> tuple[float | None, dict]:
    """Score one set of settings across the scans. (None, detail) when any scan fails to train."""
    config = TrainConfig(early_stop=False).with_values(values)
    results = {}
    for scan_id in scans:
        try:
            results[scan_id] = trainer.run(scan_id, config, steps, work / "trial", quick=True)
        except PipelineError as error:
            return None, {"error": str(error), "scan": scan_id}
        except Exception as error:  # noqa: BLE001 - an out-of-memory setting is a result, not a reason to stop
            if "out of memory" not in str(error).lower():
                raise
            return None, {"error": "out of GPU memory", "scan": scan_id}
    psnr = sum(item["val_psnr"] for item in results.values()) / len(results)
    ssim = sum(item["val_ssim"] for item in results.values()) / len(results)
    detail = {
        "val_psnr": round(psnr, 3),
        "val_ssim": round(ssim, 4),
        "gaussians": max(item["gaussians"] for item in results.values()),
        "train_seconds": sum(item["train_seconds"] for item in results.values()),
        "per_scan": {scan_id: {"val_psnr": item["val_psnr"], "val_ssim": item["val_ssim"]} for scan_id, item in results.items()},
    }
    return objective(psnr, ssim), detail


def confirm(trainer: Trainer, scan_id: str, values: dict, steps: int, output: Path, early_stop: bool) -> dict:
    config = TrainConfig(early_stop=early_stop).with_values(values)
    result = trainer.run(scan_id, config, steps, output, quick=False)
    result.pop("curve", None)
    return result


def bounded_knobs(max_gaussians: int) -> tuple[Knob, ...]:
    """The search space with the Gaussian count held under a ceiling, so quality is not bought with file size."""
    return tuple(
        Knob(knob.name, knob.default, knob.low, min(knob.high, max_gaussians), knob.scale, knob.integer)
        if knob.name == "max_gaussians"
        else knob
        for knob in KNOBS
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Hill-climb the training settings on saved scans.")
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--run", required=True, help="Name of the search; reuse it to resume.")
    parser.add_argument("--scans", required=True, help="Comma-separated scan ids with a saved dataset.")
    parser.add_argument("--steps", type=int, default=6000, help="Steps per trial.")
    parser.add_argument("--final-steps", type=int, default=15000, help="Steps for the confirmation runs; 0 skips them.")
    parser.add_argument("--max-trials", type=int, default=60)
    parser.add_argument("--budget-minutes", type=float, default=75, help="Stop searching after this long, then confirm.")
    parser.add_argument("--max-gaussians", type=int, default=2_000_000, help="Ceiling for the Gaussian count the search may try.")
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--workdir", type=Path, default=Path("/work"))
    args = parser.parse_args()

    scans = [item.strip() for item in args.scans.split(",") if item.strip()]
    prefix = f"work/hillclimb/{args.run}"
    s3 = boto3.client("s3")
    work = args.workdir / f"hillclimb-{args.run}"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    deadline = time.time() + args.budget_minutes * 60
    try:
        datasets = {scan_id: fetch_dataset(s3, args.bucket, scan_id, work) for scan_id in scans}
        trainer = Trainer(datasets)
        saved = load_json(s3, args.bucket, f"{prefix}/state.json")
        climber = HillClimber(bounded_knobs(args.max_gaussians), seed=args.seed, margin=NOISE_DB, state=saved and saved.get("climber"))
        meta = {"run": args.run, "scans": scans, "steps": args.steps, "max_gaussians_ceiling": args.max_gaussians}
        print(f"{args.run}: {len(climber.trials)} trials already done" if saved else f"{args.run}: starting")

        while len(climber.trials) < args.max_trials and time.time() < deadline:
            proposal = climber.next_trial()
            if proposal is None:
                break
            values, label = proposal
            started = time.time()
            score, detail = trial(trainer, scans, values, args.steps, work)
            won = climber.record(values, label, score, {**detail, "wall_seconds": round(time.time() - started)})
            put_json(s3, args.bucket, f"{prefix}/state.json", {**meta, "climber": climber.state()})
            shown = "failed" if score is None else f"psnr {detail['val_psnr']} ssim {detail['val_ssim']} score {score:.3f}"
            print(f"trial {len(climber.trials)}: {label}: {shown}{'  <- new best' if won else ''}", flush=True)
            if score is None and climber.best is None:
                raise PipelineError(f"The starting settings failed to train: {detail.get('error')}")

        baseline = climber.trials[0] if climber.trials else None
        report = {
            **meta,
            "trials": len(climber.trials),
            "finished": climber.finished,
            "baseline": baseline and {key: baseline.get(key) for key in ("score", "val_psnr", "val_ssim", "gaussians")},
            "best": climber.best,
            "best_score": climber.best_score if climber.best else None,
            "best_env": env_overrides(climber.best) if climber.best else None,
        }
        if climber.best and args.final_steps > 0 and time.time() < deadline + 25 * 60:
            first = scans[0]
            out = work / "confirm"
            for name, values in (("baseline", default_config()), ("best", climber.best)):
                if name == "best" and config_key(values) == config_key(default_config()):
                    report["confirm_best"] = report["confirm_baseline"]
                    break
                report[f"confirm_{name}"] = confirm(trainer, first, values, args.final_steps, out / name, early_stop=False)
                report[f"confirm_{name}"]["config"] = asdict(TrainConfig(early_stop=False).with_values(values))
            if (out / "best" / "scene.ply").exists():
                s3.upload_file(str(out / "best" / "scene.ply"), args.bucket, f"{prefix}/scene.ply")
        put_json(s3, args.bucket, f"{prefix}/result.json", report)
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
