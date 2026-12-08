"""A starting focal length for COLMAP, from what the phone reported about its lens.

Extracted frames carry no EXIF, so without one COLMAP guesses 1.2 x the image's long side: about a
45 degree view. That is close for the 1x lens and roughly three times too long for the 0.5x lens.
COLMAP still refines the focal length during bundle adjustment; the prior only gives it a better start.

Two sources, best first:
- `lens.json`, written by the app for Camera-source scans: the format's horizontal field of view.
- `poses.jsonl`, written for ARKit scans: ARKit's per-frame intrinsics in pixels of the recorded video.
"""

import json
import math
import statistics
from dataclasses import dataclass
from pathlib import Path

import cv2

MIN_FOV, MAX_FOV = 20.0, 150.0  # degrees; outside this the report is not a phone lens


@dataclass(frozen=True)
class FocalPrior:
    focal: float  # pixels, for frames of width x height
    width: int
    height: int
    source: str  # "lens" or "arkit"

    @property
    def fov_degrees(self) -> float:
        return math.degrees(2 * math.atan(max(self.width, self.height) / 2 / self.focal))

    def colmap_params(self) -> str:
        """SIMPLE_RADIAL parameters f, cx, cy, k with the principal point at the centre."""
        return f"{self.focal:.3f},{self.width / 2:.3f},{self.height / 2:.3f},0"


def frame_size(images: Path) -> tuple[int, int] | None:
    first = next(iter(sorted(images.glob("frame_*.jpg"))), None)
    image = None if first is None else cv2.imread(str(first), cv2.IMREAD_UNCHANGED)
    return None if image is None else (image.shape[1], image.shape[0])


def from_lens_file(path: Path, width: int, height: int) -> FocalPrior | None:
    """The phone's field of view runs across the sensor's long side, whichever way the video was turned."""
    try:
        fov = float(json.loads(path.read_text())["horizontalFovDegrees"])
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if not MIN_FOV <= fov <= MAX_FOV:
        return None
    focal = max(width, height) / 2 / math.tan(math.radians(fov) / 2)
    return FocalPrior(focal, width, height, "lens")


def from_poses(path: Path, width: int, height: int) -> FocalPrior | None:
    """The median ARKit focal length, scaled from the recorded video to the extracted frames."""
    recorded = None
    focals = []
    try:
        with path.open() as handle:
            for line in handle:
                try:
                    row = json.loads(line)
                except ValueError:
                    continue  # one bad line cannot lose the file
                if not isinstance(row, dict):
                    continue
                if row.get("format") == "splatstudio-arkit-poses-v1":
                    try:
                        recorded = max(int(row["width"]), int(row["height"]))
                    except (KeyError, TypeError, ValueError):
                        return None
                elif isinstance(row.get("fx"), (int, float)) and math.isfinite(row["fx"]) and row["fx"] > 0:
                    focals.append(float(row["fx"]))
    except OSError:
        return None
    if not recorded or not focals:
        return None
    prior = FocalPrior(statistics.median(focals) * max(width, height) / recorded, width, height, "arkit")
    return prior if MIN_FOV <= prior.fov_degrees <= MAX_FOV else None


def choose_prior(images: Path, lens: Path | None, poses: Path | None) -> FocalPrior | None:
    size = frame_size(images)
    if size is None:
        return None
    if lens is not None and (prior := from_lens_file(lens, *size)):
        return prior
    if poses is not None and (prior := from_poses(poses, *size)):
        return prior
    return None
