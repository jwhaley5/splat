"""Run one scan through the GPU stack without touching it: frames, COLMAP, alignment or leveling, training.

For trying a new job image (`splat/scripts/build-image.sh` with IMAGE_TAG) before it becomes `latest`.
`run_job` cannot do this safely: its input key is the one the upload trigger watches, and it writes the
scan's status, outputs and saved dataset. This reads only scans/<id>/input/ and writes one JSON file,
work/smoke/<run>/<id>.json, with the versions, the GPU, what COLMAP placed and how training scored.

  python -m splat_pipeline.smoke --bucket B --run NAME --scan ID [--steps 15000]
"""

import argparse
import json
import shutil
import subprocess
import sys
import time
import traceback
from pathlib import Path

import boto3

from . import colmap, frames, lens
from .run_job import download_optional
from .status import json_safe


def versions() -> dict:
    import gsplat
    import numpy
    import pycolmap
    import torch

    try:
        driver = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,driver_version", "--format=csv,noheader"],
            capture_output=True, text=True, timeout=30,
        ).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        driver = None
    return {
        "python": sys.version.split()[0],
        "torch": torch.__version__,
        "torch_cuda": torch.version.cuda,
        "gsplat": gsplat.__version__,
        "pycolmap": pycolmap.__version__,
        "pycolmap_cuda": bool(getattr(pycolmap, "has_cuda", False)),
        "numpy": numpy.__version__,
        "gpu_and_driver": driver,
        "cuda_available": torch.cuda.is_available(),
    }


def smoke(s3, bucket: str, scan_id: str, steps: int, work: Path) -> dict:
    prefix = f"scans/{scan_id}"
    result: dict = {"scan_id": scan_id, "versions": versions()}
    started = time.time()
    video = work / "scan.mov"
    s3.download_file(bucket, f"{prefix}/input/scan.mov", str(video))
    extracted = frames.extract_frames(video, work / "images", 240, max_width=1440, sample_fps=6)
    frame_times = extracted.pop("frame_times")
    result["frames"] = extracted
    result["frames_seconds"] = round(time.time() - started)

    poses = download_optional(s3, bucket, f"{prefix}/input/poses.jsonl", work / "poses.jsonl")
    lens_file = download_optional(s3, bucket, f"{prefix}/input/lens.json", work / "lens.json")
    prior = lens.choose_prior(work / "images", lens_file, poses)
    started = time.time()
    result["colmap"] = colmap.reconstruct(work / "images", work, 0.4, frame_times, poses, prior)
    result["colmap_seconds"] = round(time.time() - started)

    dataset = work / "dataset"
    dataset.mkdir()
    shutil.move(str(work / "images"), dataset / "images")
    shutil.move(str(work / "sparse"), dataset / "sparse")
    from . import train

    trained = train.train(dataset, work, steps, metric=bool(result["colmap"].get("metric_scale")))
    trained.pop("curve", None)
    result["train"] = trained
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--run", required=True)
    parser.add_argument("--scan", required=True)
    parser.add_argument("--steps", type=int, default=15000)
    parser.add_argument("--workdir", type=Path, default=Path("/work"))
    args = parser.parse_args()
    s3 = boto3.client("s3")
    work = args.workdir / f"smoke-{args.scan}"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    try:
        result = smoke(s3, args.bucket, args.scan, args.steps, work)
        code = 0
    except Exception as error:  # noqa: BLE001 - the point is to report what broke
        traceback.print_exc()
        result = {"scan_id": args.scan, "error": f"{type(error).__name__}: {error}"}
        code = 1
    finally:
        shutil.rmtree(work, ignore_errors=True)
    body = json.dumps(json_safe(result), indent=2, allow_nan=False)
    s3.put_object(Bucket=args.bucket, Key=f"work/smoke/{args.run}/{args.scan}.json", Body=body.encode(), ContentType="application/json")
    print(body)
    return code


if __name__ == "__main__":
    raise SystemExit(main())
