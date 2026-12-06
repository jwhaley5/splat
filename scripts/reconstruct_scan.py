# /// script
# requires-python = ">=3.11"
# dependencies = ["pycolmap==4.2.1"]
# ///
"""Extract frames from a scan video and estimate camera poses with COLMAP."""

import argparse
import json
import math
from pathlib import Path
import shutil
import subprocess
import sys

import pycolmap


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path, help="Path to the scan video")
    parser.add_argument("output", type=Path, help="New output directory (must not already exist)")
    parser.add_argument("--fps", type=float, default=2.0, help="Maximum frames per second (default: 2)")
    parser.add_argument("--max-frames", type=int, default=240, help="Approximate upper limit across the video (default: 240)")
    parser.add_argument("--max-width", type=int, default=1600, help="Maximum image width in pixels (default: 1600)")
    parser.add_argument("--matching", choices=("sequential", "exhaustive"), default="sequential")
    parser.add_argument("--threads", type=int, default=4, help="CPU threads per stage (default: 4)")
    args = parser.parse_args()

    video = args.video.expanduser().resolve()
    output = args.output.expanduser().resolve()
    if not video.is_file():
        parser.error(f"Video does not exist: {video}")
    if output.exists():
        parser.error(f"Output path already exists: {output}; choose a new directory")
    if not math.isfinite(args.fps) or args.fps <= 0 or args.max_frames < 3 or args.max_width < 64 or args.threads < 1:
        parser.error("fps and threads must be positive, max-frames at least 3, and max-width at least 64")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        parser.error("Both ffmpeg and ffprobe must be on PATH")

    duration_text = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(video),
    ], text=True).strip()
    duration = float(duration_text)
    if not math.isfinite(duration) or duration <= 0:
        parser.error("Could not determine a positive video duration")
    fps = min(args.fps, args.max_frames / duration)

    output.mkdir(parents=True)
    images = output / "images"
    models = output / "models"
    images.mkdir()
    models.mkdir()
    print(f"Extracting frames at {fps:.3f} fps from {duration:.1f} seconds of video…", flush=True)
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(video), "-vf",
        f"fps={fps:.8f},scale=min({args.max_width}\\,iw):-2", "-q:v", "2",
        str(images / "frame_%06d.jpg"),
    ], check=True)
    count = len(list(images.glob("frame_*.jpg")))
    if count < 3:
        raise RuntimeError(f"Only {count} frames were extracted; use a longer scan or higher --fps")

    database = output / "database.db"
    print(f"Extracting features from {count} frames (CPU)…", flush=True)
    extraction_options = pycolmap.FeatureExtractionOptions()
    extraction_options.num_threads = args.threads
    pycolmap.extract_features(database, images, camera_mode=pycolmap.CameraMode.SINGLE,
                              extraction_options=extraction_options, device=pycolmap.Device.cpu)
    print(f"Matching frames ({args.matching})…", flush=True)
    matcher = pycolmap.match_sequential if args.matching == "sequential" else pycolmap.match_exhaustive
    matching_options = pycolmap.FeatureMatchingOptions()
    matching_options.num_threads = args.threads
    matcher(database, matching_options=matching_options, device=pycolmap.Device.cpu)
    print("Estimating camera positions and sparse geometry…", flush=True)
    mapping_options = pycolmap.IncrementalPipelineOptions()
    mapping_options.num_threads = args.threads
    reconstructions = pycolmap.incremental_mapping(database, images, models, options=mapping_options)
    if not reconstructions:
        raise RuntimeError("COLMAP could not reconstruct a scene. Try slower motion, more textured surroundings, or --matching exhaustive.")
    model_id, model = max(reconstructions.items(), key=lambda item: item[1].num_reg_images())
    sparse = output / "sparse" / "0"
    sparse.mkdir(parents=True)
    model.write(sparse)
    model.export_PLY(output / "sparse-points.ply")
    summary = {
        "source_video": str(video), "duration_seconds": duration, "sampling_fps": fps,
        "extracted_frames": count, "registered_frames": model.num_reg_images(),
        "points_3d": model.num_points3D(), "selected_model": model_id,
        "candidate_models": len(reconstructions), "matching": args.matching,
        "pycolmap_version": pycolmap.__version__,
    }
    (output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(f"\nRegistered {summary['registered_frames']} of {count} frames; {summary['points_3d']} sparse points.")
    print(f"COLMAP dataset: {output}\nSparse point cloud: {output / 'sparse-points.ply'}")
    print("The point cloud is not a Gaussian splat; training is the next step.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (RuntimeError, OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"Reconstruction failed: {error}", file=sys.stderr)
        raise SystemExit(1)
