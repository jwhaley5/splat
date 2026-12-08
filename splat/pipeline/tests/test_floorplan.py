import json
import math

import numpy as np
import pytest

from splat_pipeline import floorplan

# A synthetic room (not a real home): 4 m by 3 m, turned 30 degrees about up, centred at (1, 0, -2) in ARKit's world
# (+y up), floor 1.2 m below the start, walls 2.5 m high, a door in the first wall and a bed in the middle.
TURN = math.radians(30)
CENTRE = np.array([1.0, 0.0, -2.0])
FLOOR_Y = -1.2


def rotation_about_up(angle: float) -> np.ndarray:
    c, s = math.cos(angle), math.sin(angle)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def transform(rotation: np.ndarray, position: np.ndarray) -> list[float]:
    m = np.eye(4)
    m[:3, :3], m[:3, 3] = rotation, position
    return [float(v) for v in m.T.reshape(-1)]  # column-major, as RoomPlan writes it


def room_local(x: float, y: float, z: float) -> np.ndarray:
    return CENTRE + rotation_about_up(TURN) @ np.array([x, y, z])


def wall(x: float, z: float, facing: float, length: float) -> dict:
    return {
        "category": {"wall": {}},
        "dimensions": [length, 2.5, 0],
        "transform": transform(rotation_about_up(TURN + facing), room_local(x, FLOOR_Y + 1.25, z)),
    }


ROOM = {
    "walls": [
        wall(0, -1.5, 0, 4.0),
        wall(2, 0, math.pi / 2, 3.0),
        wall(0, 1.5, 0, 4.0),
        wall(-2, 0, math.pi / 2, 3.0),
    ],
    "doors": [
        {"category": {"door": {"isOpen": False}}, "dimensions": [0.9, 2.0, 0], "transform": transform(rotation_about_up(TURN), room_local(1, FLOOR_Y + 1.0, -1.5))}
    ],
    "windows": [],
    "openings": [],
    "objects": [
        {"category": {"bed": {}}, "dimensions": [1.6, 0.5, 2.0], "transform": transform(rotation_about_up(TURN), room_local(0, FLOOR_Y + 0.25, 0))}
    ],
    "floors": [
        {
            "category": {"floor": {}},
            "dimensions": [4, 3, 0],
            # The floor's plane: x along the room, y across it, normal up, as RoomPlan writes floors.
            "transform": transform(rotation_about_up(TURN) @ np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]]).T @ np.eye(3), room_local(0, FLOOR_Y, 0)),
            "polygonCorners": [[-2, -1.5, 0], [2, -1.5, 0], [2, 1.5, 0], [-2, 1.5, 0]],
        }
    ],
    "sections": [{"label": "bedroom", "center": [1, 0, -2], "story": 0}],
}


def test_walls_keep_their_lengths_and_line_up_with_the_page():
    plan = floorplan.build(ROOM)
    assert sorted(w["length_m"] for w in plan["walls"]) == [3.0, 3.0, 4.0, 4.0]
    for w in plan["walls"]:
        dx, dy = w["end"][0] - w["start"][0], w["end"][1] - w["start"][1]
        assert min(abs(dx), abs(dy)) < 1e-6, "every wall runs along an axis once squared"
    assert plan["wall_height_m"] == 2.5
    assert plan["sections"] == ["bedroom"]


def test_floor_area_and_furniture():
    plan = floorplan.build(ROOM)
    assert plan["area_m2"] == 12.0
    bed = plan["objects"][0]
    assert bed["category"] == "bed" and bed["size_m"] == [1.6, 0.5, 2.0]
    xs, ys = [p[0] for p in bed["corners"]], [p[1] for p in bed["corners"]]
    assert sorted([round(max(xs) - min(xs), 2), round(max(ys) - min(ys), 2)]) == [1.6, 2.0]
    door = plan["doors"][0]
    assert door["category"] == "door" and door["length_m"] == 0.9


def test_the_plan_is_the_room_from_above_not_its_mirror():
    """Seen from above in ARKit's world (+x right, +z down the page), the floor's corners wind one way; the plan, drawn
    with y running down the page, must wind the same way."""
    plan = floorplan.build(ROOM)
    arkit_from_above = np.array([room_local(x, 0, z)[[0, 2]] for x, z in ((-2, -1.5), (2, -1.5), (2, 1.5), (-2, 1.5))])

    def winding(points):
        p = np.asarray(points)
        return np.sign(np.dot(p[:, 0], np.roll(p[:, 1], -1)) - np.dot(p[:, 1], np.roll(p[:, 0], -1)))

    assert winding(plan["floors"][0]) == winding(arkit_from_above)


def test_square_angle_folds_walls_at_right_angles():
    segments = [floorplan.surface_segment(w) for w in ROOM["walls"]]
    angle = floorplan.square_angle(segments)
    assert abs(((angle - 30) + 45) % 90 - 45) < 1e-6 or abs(((angle + 30) + 45) % 90 - 45) < 1e-6


def test_svg_and_summary(tmp_path):
    room_file = tmp_path / "room.json"
    room_file.write_text(json.dumps(ROOM))
    summary = floorplan.write(room_file, tmp_path / "out")
    assert summary == {
        "walls": 4, "doors": 1, "windows": 0, "openings": 0, "objects": 1, "area_m2": 12.0,
        "wall_height_m": 2.5, "sections": ["bedroom"], "square_deg": summary["square_deg"],
    }
    svg = (tmp_path / "out" / "floorplan.svg").read_text()
    assert svg.startswith("<svg") and "4.00 m" in svg and "bed" in svg and "12.0 m²" in svg
    assert json.loads((tmp_path / "out" / "floorplan.json").read_text())["walls"]


@pytest.mark.parametrize("broken", [{}, {"walls": []}, {"walls": [{"transform": [0] * 15, "dimensions": [1, 1, 0]}]}, "not json"])
def test_a_broken_room_is_skipped_not_fatal(tmp_path, broken):
    room_file = tmp_path / "room.json"
    room_file.write_text(broken if isinstance(broken, str) else json.dumps(broken))
    assert floorplan.write(room_file, tmp_path / "out") is None
