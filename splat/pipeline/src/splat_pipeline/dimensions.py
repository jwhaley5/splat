"""How big the scanned space is, measured from the trained Gaussians.

When the scan was aligned to ARKit the splat is in metres with gravity along -Y, so the size is a real
width, depth and height. Otherwise the units are arbitrary and only the proportions mean anything.
"""

import numpy as np

MIN_OPACITY = 0.3  # fainter Gaussians are mostly floaters
TRIM_PERCENT = 1.0  # walls, floor and ceiling hold far more than 1% of the Gaussians, floaters far less
MIN_POINTS = 1_000
MAX_POINTS = 50_000  # plenty to find the extents, and keeps the angle sweep fast
SWEEP_STEP_DEGREES = 0.5


def _extent(values: np.ndarray) -> float:
    low, high = np.percentile(values, [TRIM_PERCENT, 100.0 - TRIM_PERCENT])
    return float(high - low)


def footprint(xz: np.ndarray) -> tuple[float, float]:
    """The sides of the smallest rectangle, at any turn about the vertical, that holds the points."""
    best: tuple[float, float, float] | None = None
    for degrees in np.arange(0.0, 90.0, SWEEP_STEP_DEGREES):
        angle = np.radians(degrees)
        cos, sin = np.cos(angle), np.sin(angle)
        along = _extent(xz[:, 0] * cos + xz[:, 1] * sin)
        across = _extent(-xz[:, 0] * sin + xz[:, 1] * cos)
        if best is None or along * across < best[0]:
            best = (along * across, along, across)
    assert best is not None
    long_side, short_side = sorted(best[1:], reverse=True)
    return long_side, short_side


def principal_extents(points: np.ndarray) -> list[float]:
    """Sizes along the scene's own principal axes, largest first."""
    centered = points - points.mean(axis=0)
    _, _, axes = np.linalg.svd(centered, full_matrices=False)
    return sorted((_extent(centered @ axis) for axis in axes), reverse=True)


def room_dimensions(means: np.ndarray, opacities: np.ndarray, metric: bool) -> dict | None:
    """Width, depth and height of the scene, or None when too few solid Gaussians remain to say.

    `means` is N x 3 and `opacities` is N values in [0, 1]. With `metric` the vertical axis is Y.
    Width is the longer side of the floor's bounding rectangle, so `footprint_m2` is that rectangle's
    area and overstates an L-shaped room.
    """
    usable = np.isfinite(means).all(axis=1) & np.isfinite(opacities)
    solid = means[usable & (opacities >= MIN_OPACITY)]
    if len(solid) < MIN_POINTS:
        return None
    if len(solid) > MAX_POINTS:
        solid = solid[:: len(solid) // MAX_POINTS + 1]
    if not metric:
        return {"metric": False, "unit": "model units", "extents": [round(v, 3) for v in principal_extents(solid)]}
    width, depth = footprint(solid[:, [0, 2]])
    height = _extent(solid[:, 1])
    return {
        "metric": True,
        "unit": "m",
        "width_m": round(width, 2),
        "depth_m": round(depth, 2),
        "height_m": round(height, 2),
        "footprint_m2": round(width * depth, 1),
        "up_axis": "-y",
        "gaussians_used": int(len(solid)),
    }
