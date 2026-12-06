import argparse
import json
import os
import re
import shutil
import sys
import time
import traceback
from pathlib import Path

import boto3

from . import colmap, frames, train
from .status import Status

KEY = re.compile(r"^scans/([A-Za-z0-9-]{1,64})/input/scan\.mov$")


def main() -> int:
    parser = argparse.ArgumentParser(description="Turn a scan video in S3 into a Gaussian splat.")
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--key", required=True, help="scans/<id>/input/scan.mov")
    parser.add_argument("--workdir", type=Path, default=Path("/work"))
    args = parser.parse_args()

    match = KEY.match(args.key)
    if not match:
        print(f"Unexpected key: {args.key}", file=sys.stderr)
        return 2
    prefix = f"scans/{match.group(1)}"

    s3 = boto3.client("s3")
    status = Status(s3, args.bucket, prefix)
    target_frames = int(os.environ.get("TARGET_FRAMES", "240"))
    steps = int(os.environ.get("TOTAL_STEPS", "15000"))
    min_ratio = float(os.environ.get("MIN_REGISTERED_RATIO", "0.4"))
    work = args.workdir / match.group(1)
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    started = time.time()
    summary: dict = {"scan_id": match.group(1), "steps_requested": steps}

    try:
        status.update("processing", "download", "Downloading the video.")
        video = work / "scan.mov"
        s3.download_file(args.bucket, args.key, str(video))
        summary["duration_seconds"] = frames.probe_duration(video)

        status.update("processing", "frames", "Choosing sharp frames.")
        summary.update(
            frames.extract_frames(video, work / "images", target_frames, max_width=1440, sample_fps=6)
        )

        status.update("processing", "colmap", "Working out where the camera moved.")
        summary.update(colmap.reconstruct(work / "images", work, min_ratio))

        status.update("processing", "train", "Training the splat.")
        dataset = work / "dataset"
        dataset.mkdir()
        shutil.move(str(work / "images"), dataset / "images")
        shutil.move(str(work / "sparse"), dataset / "sparse")
        summary.update(train.train(dataset, work / "out", steps, work / "brush.log"))

        status.update("processing", "upload", "Saving the splat.")
        s3.upload_file(str(work / "out" / "scene.ply"), args.bucket, f"{prefix}/output/scene.ply")
        summary["total_seconds"] = round(time.time() - started)
        s3.put_object(
            Bucket=args.bucket,
            Key=f"{prefix}/output/summary.json",
            Body=json.dumps(summary, indent=2).encode(),
            ContentType="application/json",
        )
        status.update("ready", "done", "Your splat is ready.", registeredFrames=summary["registered_frames"])
        return 0
    except frames.PipelineError as error:
        status.update("failed", "failed", str(error))
        return 3
    except Exception as error:  # noqa: BLE001 - last resort so the app never waits forever
        traceback.print_exc()
        status.update("failed", "failed", f"Something went wrong while processing ({type(error).__name__}).")
        return 1
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
