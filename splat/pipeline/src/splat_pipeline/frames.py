import math
import shutil
import subprocess
from pathlib import Path

import cv2


class PipelineError(RuntimeError):
    """A failure whose message is safe to show to the person who made the scan."""


def probe_duration(video: Path) -> float:
    text = subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", str(video),
        ],
        text=True,
    ).strip()
    try:
        duration = float(text)
    except ValueError:
        raise PipelineError("The video could not be read.") from None
    if not math.isfinite(duration) or duration < 10:
        raise PipelineError("The scan is too short. Record at least 10 seconds.")
    return duration


def sharpest_per_window(scores: list[float], target: int) -> list[int]:
    """Split the frames into `target` consecutive windows and keep the sharpest of each."""
    if len(scores) <= target:
        return list(range(len(scores)))
    chosen = []
    for window in range(target):
        start = window * len(scores) // target
        end = (window + 1) * len(scores) // target
        chosen.append(max(range(start, end), key=lambda index: scores[index]))
    return chosen


def sharpness(path: Path) -> float:
    image = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    if image is None:
        return 0.0
    small = cv2.resize(image, (360, int(360 * image.shape[0] / image.shape[1])))
    return float(cv2.Laplacian(small, cv2.CV_64F).var())


def extract_frames(video: Path, images: Path, target: int, max_width: int, sample_fps: float) -> dict:
    """Sample densely, then keep the sharpest frame in each time window."""
    candidates = images.parent / "candidates"
    candidates.mkdir(parents=True)
    images.mkdir(parents=True)
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(video), "-vf",
            f"fps={sample_fps},scale=min({max_width}\\,iw):-2", "-q:v", "2",
            str(candidates / "c_%06d.jpg"),
        ],
        check=True,
    )
    files = sorted(candidates.glob("c_*.jpg"))
    if len(files) < 30:
        raise PipelineError(f"Only {len(files)} frames could be extracted. Record a longer scan.")
    scores = [sharpness(path) for path in files]
    keep = sharpest_per_window(scores, target)
    times = {}
    for number, index in enumerate(keep, start=1):
        name = f"frame_{number:06d}.jpg"
        shutil.copy2(files[index], images / name)
        times[name] = index / sample_fps
    shutil.rmtree(candidates)
    return {"candidate_frames": len(files), "selected_frames": len(keep), "frame_times": times}
