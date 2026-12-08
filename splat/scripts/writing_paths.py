"""Camera paths of one real scan for the web client's "Putting a scan into real metres" post.

Writes COLMAP's camera centres (as the pipeline saved them, already fitted into ARKit's metres) and ARKit's
positions at the same moments, with each frame's miss, using the pipeline's own code. Only positions leave the
work folder: no frames or pictures of the room.

The saved model does not keep each frame's time. Re-running the sharpness ranking does not reproduce the job's picks
exactly (near ties flip between ffmpeg builds), so instead the video is sampled with the job's settings and each frame
the job kept is found among those candidates by its pixels, inside its own time window. Its time is the candidate's
index over the sample rate. A frame whose match is not clearly better than the next candidate stops the script.

    uv run --no-project --with numpy --with opencv-python-headless --with pycolmap==4.2.1 \\
        python splat/scripts/writing_paths.py --work <folder with scan.mov, poses.jsonl, dataset.tar> \\
        --out web/src/writing/data/umeyama-bedroom.json
"""

import argparse
import json
import subprocess
import sys
import tarfile
from pathlib import Path

import cv2
import numpy as np
import pycolmap

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline/src"))
from splat_pipeline import align, frames  # noqa: E402

# The job's settings (run_job.py): 240 frames, sampled at 6 a second, at most 1440 wide.
TARGET_FRAMES, SAMPLE_FPS, MAX_WIDTH = 240, 6, 1440


def frame_difference(a: Path, b: Path) -> float:
    """Mean absolute grey-level difference of two frames, 0 to 255, at a small size."""
    small = [cv2.resize(cv2.imread(str(p), cv2.IMREAD_GRAYSCALE), (320, 240)).astype(np.float64) for p in (a, b)]
    return float(np.abs(small[0] - small[1]).mean())


def kept_mask(source: np.ndarray, target: np.ndarray) -> np.ndarray:
    """The frames align.fit keeps, replaying its loop exactly: fit all, then five rounds of dropping frames that miss
    by more than 2.5 x the median and refitting; the mask is the one from the last round."""
    scale, rotation, translation = align.umeyama(source, target)
    keep = np.ones(len(source), dtype=bool)
    for _ in range(5):
        residual = np.linalg.norm(scale * source @ rotation.T + translation - target, axis=1)
        keep = residual <= max(2.5 * float(np.median(residual[keep])), 1e-6)
        scale, rotation, translation = align.umeyama(source[keep], target[keep])
    return keep


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    work = args.work

    with tarfile.open(work / "dataset.tar") as tar:
        tar.extractall(work / "job", filter="data")

    # 1. Sample the video exactly as frames.extract_frames does, then find each kept frame among the candidates.
    candidates = work / "candidates"
    if not candidates.exists():
        candidates.mkdir()
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(work / "scan.mov"), "-vf",
             f"fps={SAMPLE_FPS},scale=min({MAX_WIDTH}\\,iw):-2", "-q:v", "2", str(candidates / "c_%06d.jpg")],
            check=True,
        )
    files = sorted(candidates.glob("c_*.jpg"))
    small = lambda path: cv2.resize(cv2.imread(str(path), cv2.IMREAD_GRAYSCALE), (320, 240)).astype(np.float64)  # noqa: E731
    kept_names = sorted(p.name for p in (work / "job/images").glob("frame_*.jpg"))
    times: dict[str, float] = {}
    best_scores, margins = [], []
    for number, name in enumerate(kept_names, start=1):
        window = (number - 1) * len(files) // TARGET_FRAMES, number * len(files) // TARGET_FRAMES
        frame = small(work / "job/images" / name)
        scores = sorted((float(np.abs(frame - small(files[index])).mean()), index) for index in range(*window))
        best, runner_up = scores[0], scores[1] if len(scores) > 1 else (float("inf"), -1)
        best_scores.append(best[0])
        margins.append(runner_up[0] - best[0])
        times[name] = best[1] / SAMPLE_FPS
    print(f"candidates {len(files)} (job: 2331), kept frames {len(kept_names)}")
    print(f"match difference: worst {max(best_scores):.2f}, median {float(np.median(best_scores)):.2f} of 255; gap to runner-up: smallest {min(margins):.2f}, median {float(np.median(margins)):.2f}")
    if len(files) != 2331 or max(best_scores) > 2.0 or min(margins) < 0.5:
        print("A kept frame could not be identified clearly; refusing to use the times.", file=sys.stderr)
        return 1

    # 2. Pair each placed camera with ARKit's position at its moment, as align_reconstruction does.
    model = pycolmap.Reconstruction(str(work / "job/sparse/0"))
    arkit_times, arkit_positions = align.read_arkit_positions(work / "poses.jsonl")
    rows = []
    for image in model.images.values():
        moment = times.get(image.name)
        if moment is None or not arkit_times[0] <= moment <= arkit_times[-1]:
            continue
        rows.append((moment, image.name, np.array(image.projection_center())))
    rows.sort()
    colmap_centres = np.stack([row[2] for row in rows])
    target = align.positions_at(arkit_times, arkit_positions, np.array([row[0] for row in rows])) @ align.FINAL_FROM_ARKIT.T

    # 3. The saved model is already fitted, so fitting again should change almost nothing; that is the check.
    alignment = align.fit(colmap_centres, target)
    if alignment is None:
        print("The fit was rejected on the saved model.", file=sys.stderr)
        return 1
    keep = kept_mask(colmap_centres, target)
    miss = np.linalg.norm(colmap_centres - target, axis=1)
    if int(keep.sum()) != alignment.inliers:
        print("The replayed mask does not match align.fit's count.", file=sys.stderr)
        return 1
    print(f"refit scale {alignment.scale:.4f}, rmse {alignment.rmse:.3f} m, pairs {alignment.pairs}, kept {alignment.inliers} (mask {int(keep.sum())})")

    # The whole trusted ARKit path, thinned for drawing, in the same frame.
    path = arkit_positions @ align.FINAL_FROM_ARKIT.T
    step = max(1, len(path) // 600)
    mm = lambda values: [round(float(v), 3) for v in values]  # noqa: E731
    data = {
        "scan": "ARKit capture slower bedroom",
        "upAxis": "-y",
        "note": "Generated by splat/scripts/writing_paths.py from the pipeline's saved model and ARKit poses. Metres, final frame (up is -y).",
        "refit": {"scale": round(alignment.scale, 4), "rmseM": round(alignment.rmse, 4), "pairs": alignment.pairs, "kept": alignment.inliers},
        "arkitPath": [mm(p) for p in path[::step]],
        "frames": [
            {"t": round(row[0], 3), "colmap": mm(c), "arkit": mm(a), "missM": round(float(m), 4), "kept": bool(k)}
            for row, c, a, m, k in zip(rows, colmap_centres, target, miss, keep)
        ],
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(f"wrote {args.out} ({args.out.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
