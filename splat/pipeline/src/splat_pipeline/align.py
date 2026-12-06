"""Put the COLMAP model into the real world using the phone's ARKit poses.

COLMAP's coordinates are arbitrary: no units and a random orientation. ARKit measures in metres and
its world is gravity-aligned. Both give a camera position for the same frames, so one similarity
transform (scale, rotation, translation) fitted between the two paths puts the splat in metres with
a known "up".
"""

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pycolmap

# ARKit's world has +Y up. Splat viewers expect the COLMAP convention (+Y down), so the final frame
# is ARKit's rotated half a turn about X: metres, gravity along +Y.
FINAL_FROM_ARKIT = np.diag([1.0, -1.0, -1.0])

TRUSTED_TRACKING = {"normal", "excessiveMotion", "insufficientFeatures"}
MIN_PAIRS = 12
MAX_RELATIVE_RMSE = 0.06  # of the camera path's extent
MIN_PLANARITY = 0.05  # second / first spread: rejects a path that is a straight line


@dataclass
class Alignment:
    scale: float
    rotation: np.ndarray  # 3 x 3
    translation: np.ndarray  # 3
    rmse: float  # metres, over the frames used
    pairs: int
    inliers: int


def read_arkit_positions(path: Path) -> tuple[np.ndarray, np.ndarray]:
    """Times (seconds into the video) and camera positions (metres) from poses.jsonl.

    Lines that are truncated or malformed are skipped, so one bad line cannot lose the whole file.
    """
    times, positions = [], []
    with path.open() as handle:
        for line in handle:
            try:
                row = json.loads(line)
                if "matrix" not in row or row.get("tracking") not in TRUSTED_TRACKING:
                    continue
                moment = float(row["t"])
                translation = [float(value) for value in row["matrix"][12:15]]
            except (ValueError, KeyError, TypeError):
                continue
            if len(translation) != 3:
                continue
            times.append(moment)
            positions.append(translation)  # column-major matrix, so these are the translation
    return np.array(times, dtype=np.float64), np.array(positions, dtype=np.float64)


def positions_at(times: np.ndarray, positions: np.ndarray, wanted: np.ndarray) -> np.ndarray:
    return np.stack([np.interp(wanted, times, positions[:, axis]) for axis in range(3)], axis=1)


def umeyama(source: np.ndarray, target: np.ndarray) -> tuple[float, np.ndarray, np.ndarray]:
    """The scale, rotation and translation that best map `source` onto `target`."""
    count = len(source)
    source_mean, target_mean = source.mean(axis=0), target.mean(axis=0)
    source_centered, target_centered = source - source_mean, target - target_mean
    covariance = target_centered.T @ source_centered / count
    u, singular, vt = np.linalg.svd(covariance)
    flip = np.eye(3)
    if np.linalg.det(u) * np.linalg.det(vt) < 0:
        flip[2, 2] = -1.0
    rotation = u @ flip @ vt
    variance = (source_centered**2).sum() / count
    scale = float(np.trace(np.diag(singular) @ flip) / variance)
    translation = target_mean - scale * rotation @ source_mean
    return scale, rotation, translation


def fit(source: np.ndarray, target: np.ndarray) -> Alignment | None:
    """Fit a similarity transform, dropping frames where the two paths disagree."""
    if len(source) < MIN_PAIRS:
        return None
    spread = np.linalg.svd(source - source.mean(axis=0), compute_uv=False)
    if spread[0] < 1e-9 or spread[1] / spread[0] < MIN_PLANARITY:
        return None
    keep = np.ones(len(source), dtype=bool)
    scale, rotation, translation = umeyama(source, target)
    for _ in range(5):
        residual = np.linalg.norm(scale * source @ rotation.T + translation - target, axis=1)
        limit = max(2.5 * float(np.median(residual[keep])), 1e-6)
        keep = residual <= limit
        if keep.sum() < max(MIN_PAIRS, len(source) // 2):
            return None
        scale, rotation, translation = umeyama(source[keep], target[keep])
    residual = np.linalg.norm(scale * source @ rotation.T + translation - target, axis=1)
    extent = float(np.linalg.norm(target.max(axis=0) - target.min(axis=0)))
    rmse = float(np.sqrt((residual[keep] ** 2).mean()))
    if scale <= 0 or extent <= 0 or rmse / extent > MAX_RELATIVE_RMSE:
        return None
    return Alignment(scale, rotation, translation, rmse, len(source), int(keep.sum()))


def align_reconstruction(
    model: pycolmap.Reconstruction,
    frame_times: dict[str, float],
    poses: Path,
) -> Alignment | None:
    """Fit the model to the ARKit path and apply it in place. Returns None when it can't be trusted."""
    times, positions = read_arkit_positions(poses)
    if len(times) < 2:
        return None
    names, centers, wanted = [], [], []
    for image in model.images.values():
        moment = frame_times.get(image.name)
        if moment is None or not times[0] <= moment <= times[-1]:
            continue
        names.append(image.name)
        centers.append(np.array(image.projection_center()))
        wanted.append(moment)
    if not names:
        return None
    colmap_centers = np.stack(centers)
    arkit_centers = positions_at(times, positions, np.array(wanted))
    # ARKit -> final frame is a half turn, so fit COLMAP straight onto the final frame.
    target = arkit_centers @ FINAL_FROM_ARKIT.T
    alignment = fit(colmap_centers, target)
    if alignment is None:
        return None
    model.transform(
        pycolmap.Sim3d(
            alignment.scale,
            pycolmap.Rotation3d(alignment.rotation),
            alignment.translation,
        )
    )
    return alignment
