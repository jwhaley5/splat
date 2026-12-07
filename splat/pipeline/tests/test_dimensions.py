import numpy as np

from splat_pipeline.dimensions import footprint, room_dimensions


def room_surface(width=5.0, depth=4.0, height=2.5, count=40_000, yaw_degrees=30.0, seed=2):
    """Points on the six faces of a box, turned about the vertical axis. Up is -Y, as in an aligned scan."""
    rng = np.random.default_rng(seed)
    points = rng.uniform(0, 1, (count, 3))
    face = rng.integers(0, 3, count)
    side = rng.integers(0, 2, count)
    for axis in range(3):
        chosen = face == axis
        points[chosen, axis] = side[chosen]
    points = (points - 0.5) * np.array([width, -height, depth])
    angle = np.radians(yaw_degrees)
    turn = np.array([[np.cos(angle), 0, np.sin(angle)], [0, 1, 0], [-np.sin(angle), 0, np.cos(angle)]])
    return points @ turn.T


def test_measures_a_turned_room_in_metres():
    result = room_dimensions(room_surface(), np.ones(40_000), metric=True)
    assert result is not None and result["metric"]
    assert abs(result["width_m"] - 5.0) < 0.1
    assert abs(result["depth_m"] - 4.0) < 0.1
    assert abs(result["height_m"] - 2.5) < 0.05
    assert abs(result["footprint_m2"] - 20.0) < 1.0


def test_ignores_floaters_and_faint_gaussians():
    points = room_surface()
    rng = np.random.default_rng(5)
    floaters = rng.uniform(-12, 12, (150, 3))  # well under 1% of the Gaussians
    faint = rng.uniform(-12, 12, (5_000, 3))
    means = np.concatenate([points, floaters, faint])
    opacities = np.concatenate([np.ones(len(points) + len(floaters)), np.full(len(faint), 0.05)])
    result = room_dimensions(means, opacities, metric=True)
    assert result is not None
    assert abs(result["width_m"] - 5.0) < 0.15
    assert abs(result["height_m"] - 2.5) < 0.1


def test_without_metric_scale_reports_only_proportions():
    result = room_dimensions(room_surface(), np.ones(40_000), metric=False)
    assert result is not None and not result["metric"]
    assert "width_m" not in result
    assert result["unit"] == "model units"
    assert result["extents"] == sorted(result["extents"], reverse=True)


def test_too_few_solid_gaussians_gives_nothing():
    assert room_dimensions(room_surface(count=500), np.ones(500), metric=True) is None
    assert room_dimensions(room_surface(), np.full(40_000, 0.1), metric=True) is None


def test_footprint_finds_the_tightest_rectangle():
    rng = np.random.default_rng(1)
    corners = np.array([[0, 0], [6, 0], [6, 2], [0, 2]], dtype=float)
    edge = rng.uniform(0, 1, (20_000, 1))
    start, end = corners[rng.integers(0, 4, 20_000)], corners[(rng.integers(0, 4, 20_000))]
    points = start + (end - start) * edge
    angle = np.radians(40)
    turned = points @ np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]]).T
    long_side, short_side = footprint(turned)
    assert abs(long_side - 6.0) < 0.15 and abs(short_side - 2.0) < 0.15


def test_non_finite_positions_are_ignored_not_fatal():
    points = room_surface()
    points[:50] = np.nan
    points[50:60] = np.inf
    for metric in (True, False):
        result = room_dimensions(points, np.ones(len(points)), metric=metric)
        assert result is not None
        values = [value for value in result.values() if isinstance(value, float)]
        assert all(np.isfinite(values))
    metric_result = room_dimensions(points, np.ones(len(points)), metric=True)
    assert abs(metric_result["width_m"] - 5.0) < 0.15
