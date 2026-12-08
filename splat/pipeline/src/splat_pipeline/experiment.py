"""Compare COLMAP with and without the focal prior on the same frames of one scan.

Both arms see identical frames, so the prior is the only difference. Each arm records how many frames
lined up, the reprojection error, the focal length COLMAP settled on and, for ARKit scans, how well
the camera path matches ARKit's in metres. With EXPERIMENT_STEPS above 0 each arm also trains a short
splat and reports its held-out PSNR.

Writes scans/<id>/experiments/focal-<UTC time>.json and nothing else: the scan's status, splat and
saved dataset are left alone, so it is safe to run on a finished scan. Runs as a Batch job with the
pipeline's job definition and the command overridden (see splat/scripts/focal_experiment.py):

  python -m splat_pipeline.experiment --bucket B --key scans/<id>/input/scan.mov

EXPERIMENT_FOV (degrees across the long side) stands in for a missing lens.json, for scans recorded
before the app reported its lens.
"""

import argparse
import json
import os
import shutil
import sys
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path

import boto3

from . import colmap, frames, lens
from .run_job import KEY, download_optional
from .status import json_safe

TRAIN_KEYS = ("val_psnr", "val_views", "train_views", "gaussians", "steps_run", "train_seconds", "final_loss")


def fov_override(images: Path) -> lens.FocalPrior | None:
    value = os.environ.get("EXPERIMENT_FOV")
    size = lens.frame_size(images)
    if not value or size is None:
        return None
    path = images.parent / "override-lens.json"
    path.write_text(json.dumps({"horizontalFovDegrees": float(value)}))
    prior = lens.from_lens_file(path, *size)
    return None if prior is None else lens.FocalPrior(prior.focal, prior.width, prior.height, "override")


def run_arm(name, images, work, prior, frame_times, poses, steps, min_ratio) -> dict:
    """One COLMAP run, and optionally a short training run, without failing the experiment."""
    arm: dict = {"arm": name}
    work.mkdir(parents=True)
    started = time.time()
    try:
        # No minimum here: a low share of frames lining up is a result to record, not a reason to stop.
        arm.update(colmap.reconstruct(images, work, 0.0, frame_times, poses, prior))
    except frames.PipelineError as error:
        arm["failed"] = str(error)
        return arm
    arm["colmap_seconds"] = round(time.time() - started)
    arm["passes_production_minimum"] = arm["registered_ratio"] >= min_ratio
    if steps <= 0:
        return arm
    from . import train  # imported late: the training stack is large

    dataset = work / "dataset"
    dataset.mkdir()
    (dataset / "images").symlink_to(images.resolve())
    shutil.move(str(work / "sparse"), dataset / "sparse")
    try:
        result = train.train(dataset, work / "out", steps, metric=bool(arm.get("metric_scale")))
    except frames.PipelineError as error:
        arm["train_failed"] = str(error)
        return arm
    arm.update({key: result.get(key) for key in TRAIN_KEYS})
    return arm


def main() -> int:
    parser = argparse.ArgumentParser(description="Compare COLMAP with and without the focal prior.")
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--key", required=True, help="scans/<id>/input/scan.mov")
    parser.add_argument("--workdir", type=Path, default=Path("/work"))
    args = parser.parse_args()
    match = KEY.match(args.key)
    if not match:
        print(f"Unexpected key: {args.key}", file=sys.stderr)
        return 2
    scan_id = match.group(1)
    prefix = f"scans/{scan_id}"
    steps = int(os.environ.get("EXPERIMENT_STEPS", "5000"))
    min_ratio = float(os.environ.get("MIN_REGISTERED_RATIO", "0.4"))
    target_frames = int(os.environ.get("TARGET_FRAMES", "240"))
    s3 = boto3.client("s3")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    work = args.workdir / f"{scan_id}-focal-experiment"  # never the directory a real job for this scan uses
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    report: dict = {"scan_id": scan_id, "started_at": stamp, "experiment_steps": steps, "min_registered_ratio": min_ratio}
    try:
        video = work / "scan.mov"
        s3.download_file(args.bucket, args.key, str(video))
        report["duration_seconds"] = frames.probe_duration(video)
        extracted = frames.extract_frames(video, work / "images", target_frames, max_width=1440, sample_fps=6)
        frame_times = extracted.pop("frame_times")
        report.update(extracted)
        video.unlink()
        poses = download_optional(s3, args.bucket, f"{prefix}/input/poses.jsonl", work / "poses.jsonl")
        lens_file = download_optional(s3, args.bucket, f"{prefix}/input/lens.json", work / "lens.json")
        report["lens_report"] = json.loads(lens_file.read_text()) if lens_file else None
        report["has_poses"] = poses is not None
        prior = lens.choose_prior(work / "images", lens_file, poses) or fov_override(work / "images")
        if prior is None:
            report["skipped"] = "The scan has no lens information. Set EXPERIMENT_FOV to supply one."
        else:
            report["prior"] = {"source": prior.source, "focal_px": round(prior.focal, 2), "fov_deg": round(prior.fov_degrees, 2)}
            report["arms"] = [
                run_arm(name, work / "images", work / name, arm_prior, frame_times, poses, steps, min_ratio)
                for name, arm_prior in (("default", None), ("prior", prior))
            ]
    except Exception as error:  # noqa: BLE001 - record what went wrong rather than leave no trace
        traceback.print_exc()
        report["error"] = f"{type(error).__name__}: {error}"
    finally:
        shutil.rmtree(work, ignore_errors=True)
    key = f"{prefix}/experiments/focal-{stamp}.json"
    s3.put_object(
        Bucket=args.bucket,
        Key=key,
        Body=json.dumps(json_safe(report), indent=2, allow_nan=False).encode(),
        ContentType="application/json",
    )
    print(f"{scan_id}: wrote s3://{args.bucket}/{key}")
    return 1 if "error" in report else 0


if __name__ == "__main__":
    raise SystemExit(main())
