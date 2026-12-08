import argparse
import json
import os
import re
import shutil
import sys
import tarfile
import time
import traceback
from pathlib import Path

import boto3
from botocore.exceptions import ClientError

from . import colmap, frames, lens
from .scans import ScanRecord
from .status import Status, json_safe

KEY = re.compile(r"^scans/([A-Za-z0-9-]{1,64})/input/scan\.mov$")


def object_exists(s3, bucket: str, key: str) -> bool:
    try:
        s3.head_object(Bucket=bucket, Key=key)
        return True
    except ClientError as error:
        if error.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
            return False
        raise


def download_optional(s3, bucket: str, key: str, path: Path) -> Path | None:
    """Downloads an input the job can do without, or returns None when the scan has none."""
    if not object_exists(s3, bucket, key):
        return None
    s3.download_file(bucket, key, str(path))
    return path


def pack(dataset: Path, archive: Path) -> None:
    with tarfile.open(archive, "w") as tar:
        tar.add(dataset / "images", arcname="images")
        tar.add(dataset / "sparse", arcname="sparse")


def unpack(archive: Path, dataset: Path) -> None:
    dataset.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive) as tar:
        tar.extractall(dataset, filter="data")


def upload_preview(s3, bucket: str, prefix: str, output: Path) -> bool:
    """Uploads the preview pictures. A picture is a nicety, so a failure leaves the scan ready without one."""
    try:
        for name in ("preview.jpg", "thumb.jpg"):
            s3.upload_file(
                str(output / name), bucket, f"{prefix}/output/{name}", ExtraArgs={"ContentType": "image/jpeg"}
            )
        return True
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        return False


def make_floor_plan(s3, bucket: str, prefix: str, work: Path) -> dict | None:
    """The floor plan from RoomPlan's room, when the scan was recorded with it on. A bonus: never fails the job."""
    try:
        room = download_optional(s3, bucket, f"{prefix}/input/room.json", work / "room.json")
        if room is None:
            return None
        from .floorplan import write

        plan = write(room, work / "floorplan")
        if plan is None:
            return None
        for name, content_type in (("floorplan.svg", "image/svg+xml"), ("floorplan.json", "application/json")):
            s3.upload_file(str(work / "floorplan" / name), bucket, f"{prefix}/output/{name}", ExtraArgs={"ContentType": content_type})
    except Exception as error:  # noqa: BLE001 - the splat is what matters; the plan can be made again
        print(f"floor plan not uploaded: {type(error).__name__}: {error}")
        return None
    return plan


def preview_only(s3, bucket: str, prefix: str, caches: tuple[str, str], work: Path, scan_id: str) -> int:
    """Adds preview pictures to a finished scan from its saved splat and camera positions, without retraining."""
    from . import train
    from .preview import render_preview

    saved = next((key for key in caches if object_exists(s3, bucket, key)), None)
    if not saved or not object_exists(s3, bucket, f"{prefix}/output/scene.ply"):
        print(f"{scan_id}: no saved dataset or splat; nothing to render", file=sys.stderr)
        return 3
    archive = work / "dataset.tar"
    s3.download_file(bucket, saved, str(archive))
    unpack(archive, work / "dataset")
    splat_file = work / "scene.ply"
    s3.download_file(bucket, f"{prefix}/output/scene.ply", str(splat_file))
    splats = train.load_ply(splat_file, "cuda")
    scene = train.load_scene(work / "dataset", train.MAX_SIDE)
    views = train.to_device(scene.val or scene.train, "cuda")
    # Datasets saved before alignment.json existed still have the alignment in the job's summary.
    frame = work / "dataset" / "sparse" / "alignment.json"
    if frame.exists():
        metric = bool(json.loads(frame.read_text()).get("metric_scale"))
    else:
        try:
            saved_summary = json.loads(s3.get_object(Bucket=bucket, Key=f"{prefix}/output/summary.json")["Body"].read())
            metric = bool(saved_summary.get("metric_scale") or saved_summary.get("aligned_to_arkit"))
        except ClientError:
            metric = False
    if not render_preview(train.render, splats, views, work / "out", train.SH_DEGREE, metric):
        return 1
    if not upload_preview(s3, bucket, prefix, work / "out"):
        return 1
    # Only the preview flag changes; the scan's state, stages and timings stay as the original job left them.
    key = f"{prefix}/status.json"
    body = json.loads(s3.get_object(Bucket=bucket, Key=key)["Body"].read(), parse_constant=lambda _: None)
    body["hasPreview"] = True
    s3.put_object(Bucket=bucket, Key=key, Body=json.dumps(json_safe(body), allow_nan=False).encode(), ContentType="application/json")
    record = ScanRecord.from_environment(scan_id)
    if record is not None:
        record.update(hasPreview=True)
    print(f"{scan_id}: preview added")
    return 0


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
    cache_key = f"work/{match.group(1)}/dataset.tar"  # its own prefix so a lifecycle rule can expire it
    legacy_cache_key = f"{prefix}/work/dataset.tar"

    s3 = boto3.client("s3")
    status = Status(s3, args.bucket, prefix, ScanRecord.from_environment(match.group(1)))
    target_frames = int(os.environ.get("TARGET_FRAMES", "240"))
    steps = int(os.environ.get("TOTAL_STEPS", "15000"))
    min_ratio = float(os.environ.get("MIN_REGISTERED_RATIO", "0.4"))
    reuse = os.environ.get("REUSE_DATASET") == "1"
    # On unless turned off, so a job can be rerun the old way to compare (see splat_pipeline.experiment).
    use_focal_prior = os.environ.get("FOCAL_PRIOR", "1") != "0"
    work = args.workdir / match.group(1)
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    if os.environ.get("PREVIEW_ONLY") == "1":
        try:
            return preview_only(s3, args.bucket, prefix, (cache_key, legacy_cache_key), work, match.group(1))
        finally:
            shutil.rmtree(work, ignore_errors=True)
    started = time.time()
    summary: dict = {"scan_id": match.group(1), "steps_requested": steps}

    try:
        dataset = work / "dataset"
        saved = next(
            (key for key in (cache_key, legacy_cache_key) if reuse and object_exists(s3, args.bucket, key)),
            None,
        )
        if saved:
            status.update("processing", "download", "Using the saved camera positions.")
            archive = work / "dataset.tar"
            s3.download_file(args.bucket, saved, str(archive))
            unpack(archive, dataset)
            archive.unlink()
            summary["reused_dataset"] = True
            frame = dataset / "sparse" / "alignment.json"  # missing from datasets saved before it existed
            if frame.exists():
                summary.update(json.loads(frame.read_text()))
        else:
            status.update("processing", "download", "Downloading the video.")
            video = work / "scan.mov"
            s3.download_file(args.bucket, args.key, str(video))
            summary["duration_seconds"] = frames.probe_duration(video)

            status.update("processing", "frames", "Choosing sharp frames.")
            extracted = frames.extract_frames(
                video, work / "images", target_frames, max_width=1440, sample_fps=6
            )
            frame_times = extracted.pop("frame_times")
            summary.update(extracted)

            poses = download_optional(s3, args.bucket, f"{prefix}/input/poses.jsonl", work / "poses.jsonl")
            lens_file = download_optional(s3, args.bucket, f"{prefix}/input/lens.json", work / "lens.json")
            prior = lens.choose_prior(work / "images", lens_file, poses) if use_focal_prior else None
            summary["focal_prior_enabled"] = use_focal_prior

            status.update("processing", "colmap", "Working out where the camera moved.")
            summary.update(
                colmap.reconstruct(work / "images", work, min_ratio, frame_times, poses, prior)
            )
            dataset.mkdir()
            shutil.move(str(work / "images"), dataset / "images")
            shutil.move(str(work / "sparse"), dataset / "sparse")
            video.unlink()
            archive = work / "dataset.tar"
            pack(dataset, archive)
            s3.upload_file(str(archive), args.bucket, cache_key)
            archive.unlink()

        from . import train  # imported late: the training stack is large

        def progress(step: int, total: int) -> None:
            status.update("processing", "train", f"Training the splat ({step:,} of {total:,} steps).")

        def on_draft(step: int, path: Path) -> None:
            s3.upload_file(str(path), args.bucket, f"{prefix}/output/scene-draft.ply")
            status.set(draftStep=step)
            status.update("processing", "train", f"Draft ready from step {step:,}. Still refining.")
            path.unlink()

        status.update("processing", "train", "Training the splat.")
        summary.update(
            train.train(dataset, work / "out", steps, progress, on_draft, metric=bool(summary.get("metric_scale")))
        )

        status.update("processing", "upload", "Saving the splat.")
        s3.upload_file(str(work / "out" / "scene.ply"), args.bucket, f"{prefix}/output/scene.ply")
        summary["has_preview"] = upload_preview(s3, args.bucket, prefix, work / "out") if summary.get("has_preview") else False
        summary["floor_plan"] = make_floor_plan(s3, args.bucket, prefix, work)
        summary["total_seconds"] = round(time.time() - started)
        s3.put_object(
            Bucket=args.bucket,
            Key=f"{prefix}/output/summary.json",
            Body=json.dumps(json_safe(summary), indent=2, allow_nan=False).encode(),
            ContentType="application/json",
        )
        s3.delete_object(Bucket=args.bucket, Key=f"{prefix}/output/scene-draft.ply")
        status.set(draftStep=None)
        status.record_fields(
            valPsnr=summary.get("val_psnr"),
            gaussians=summary.get("gaussians"),
            registeredRatio=summary.get("registered_ratio"),
            alignRmseM=summary.get("align_rmse_m"),
            metricScale=summary.get("metric_scale"),
            totalSeconds=summary.get("total_seconds"),
        )
        status.update(
            "ready",
            "done",
            "Your splat is ready.",
            dimensions=summary.get("dimensions"),
            hasPreview=summary["has_preview"],
            hasFloorPlan=summary["floor_plan"] is not None,
        )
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
