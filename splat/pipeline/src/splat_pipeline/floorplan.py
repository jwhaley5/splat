"""A floor plan from Apple's RoomPlan, in the splat's frame.

ARKit scans recorded with the floor plan on carry `input/room.json`: RoomPlan's `CapturedRoom` (walls, doors, windows,
openings, floors and furniture as rectangles with 4x4 transforms) in the ARKit world that `poses.jsonl` uses. The
splat is fitted to that world and then turned by `align.FINAL_FROM_ARKIT`, so the same turn puts the room on the splat
with no further fitting.

The plan is the room seen from above. In the final frame up is -y, and looking down, +x points right and -z points
down the page, so plan coordinates are (x, -z): drawn with y running down (SVG), the plan is the room from above, not
its mirror image. It is also turned about up so the longest walls run along the page (`square_deg`), which is how
floor plans are drawn. Kept free of torch so it can be tested anywhere.
"""

import json
import math
from pathlib import Path
from xml.sax.saxutils import escape

import numpy as np

from .align import FINAL_FROM_ARKIT

SURFACES = ("walls", "doors", "windows", "openings")
CONFIDENCE = ("low", "medium", "high")


def _items(room: dict, name: str) -> list[dict]:
    """The objects under `name`; a missing key, a non-list or a non-dict entry is ignored rather than fatal."""
    items = room.get(name)
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _matrix(values) -> np.ndarray:
    """A 4x4 transform from RoomPlan's 16 numbers, which are column-major (simd_float4x4 as columns)."""
    m = np.asarray(values, dtype=np.float64)
    if m.shape != (16,) or not np.all(np.isfinite(m)):
        raise ValueError("a transform must be 16 finite numbers")
    return m.reshape(4, 4).T


def _to_final(points: np.ndarray) -> np.ndarray:
    return points @ FINAL_FROM_ARKIT.T


def _finite(points: np.ndarray, what: str) -> np.ndarray:
    if not np.all(np.isfinite(points)):
        raise ValueError(f"{what} has a coordinate that is not a number")
    return points


def _dimensions(item: dict) -> np.ndarray:
    """RoomPlan's (width, height, depth) in metres, checked: a missing or non-finite size is not a usable item."""
    dims = np.asarray(item["dimensions"], dtype=np.float64)
    if dims.shape != (3,) or not np.all(np.isfinite(dims)):
        raise ValueError("dimensions must be 3 finite numbers")
    return dims


def _category(item: dict) -> str:
    """RoomPlan encodes a category as a one-key object, e.g. {"door": {"isOpen": false}}."""
    category = item.get("category")
    if isinstance(category, dict) and category:
        return next(iter(category))
    return str(category) if category else "unknown"


def _confidence(item: dict) -> str:
    """RoomPlan's confidence for a surface or object, an enum encoded as a one-key object e.g. {"low": {}} (a plain
    string is accepted too); absent or unknown counts as high and is drawn as before."""
    value = item.get("confidence")
    if isinstance(value, dict) and value:
        value = next(iter(value))
    return value.lower() if isinstance(value, str) and value.lower() in CONFIDENCE else "high"


def surface_segment(item: dict) -> np.ndarray:
    """A wall, door, window or opening as its bottom edge's two ends in the final frame, shape (2, 3)."""
    m = _matrix(item["transform"])
    half = float(_dimensions(item)[0]) / 2
    centre, along = m[:3, 3], m[:3, 0]
    ends = np.stack([centre - along * half, centre + along * half])
    return _finite(_to_final(ends), "a surface")


def object_footprint(item: dict) -> np.ndarray:
    """A piece of furniture's box seen from above: four corners in the final frame, shape (4, 3)."""
    m = _matrix(item["transform"])
    dims = _dimensions(item)
    hx, hz = float(dims[0]) / 2, float(dims[2]) / 2
    centre, ax, az = m[:3, 3], m[:3, 0], m[:3, 2]
    corners = np.stack([centre + ax * sx * hx + az * sz * hz for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    return _finite(_to_final(corners), "a furniture box")


def floor_polygon(item: dict) -> np.ndarray:
    """A floor's outline in the final frame. Its corners are given in the floor's own plane (x and y of its transform)."""
    m = _matrix(item["transform"])
    corners = np.asarray(item.get("polygonCorners") or [], dtype=np.float64).reshape(-1, 3)
    world = m[:3, 3] + corners[:, :1] * m[:3, 0] + corners[:, 1:2] * m[:3, 1]
    return _finite(_to_final(world), "a floor")


def polygon_area(points: np.ndarray) -> float:
    """Shoelace area of a closed outline given as (x, z) points."""
    if len(points) < 3:
        return 0.0
    x, z = points[:, 0], points[:, 1]
    return abs(float(np.dot(x, np.roll(z, -1)) - np.dot(z, np.roll(x, -1)))) / 2


def _point_in_polygon(point, polygon: np.ndarray) -> bool:
    """Ray casting: is (x, z) inside this closed outline? A point exactly on an edge may fall either way."""
    x, z = point
    inside = False
    for (x1, z1), (x2, z2) in zip(polygon, np.roll(polygon, -1, axis=0)):
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1) + x1:
            inside = not inside
    return inside


def _wall_loops(walls: list[dict], tolerance: float = 0.05) -> list[np.ndarray]:
    """Wall centre lines joined end to end into closed outlines, for a room saved without a floor."""
    segments = [(np.asarray(w["start"], dtype=np.float64), np.asarray(w["end"], dtype=np.float64)) for w in walls]
    used = [False] * len(segments)
    loops = []

    def near(a: np.ndarray, b: np.ndarray) -> bool:
        return float(np.linalg.norm(a - b)) <= tolerance

    for i, (start, end) in enumerate(segments):
        if used[i]:
            continue
        used[i] = True
        loop = [start, end]
        growing = True
        while growing:
            growing = False
            for j, (a, b) in enumerate(segments):
                if used[j]:
                    continue
                if near(loop[-1], a):
                    loop.append(b)
                elif near(loop[-1], b):
                    loop.append(a)
                elif near(loop[0], b):
                    loop.insert(0, a)
                elif near(loop[0], a):
                    loop.insert(0, b)
                else:
                    continue
                used[j] = True
                growing = True
        if len(loop) >= 4 and near(loop[0], loop[-1]):
            loops.append(np.asarray(loop[:-1]))
    return loops


# A 5 by 5 grid of points inside a furniture box: enough to say "mostly outside" without clipping two outlines.
_SAMPLES = (0.1, 0.3, 0.5, 0.7, 0.9)


def _mostly_outside(corners: np.ndarray, outlines: list[np.ndarray]) -> bool:
    """Whether more than half of a furniture box lies outside every room outline. Sampled, as the box is a rectangle
    and the outlines may be any shape; a rough area is all a warning needs."""
    if not outlines:
        return False
    c = np.asarray(corners, dtype=np.float64)
    inside = 0
    for u in _SAMPLES:
        for v in _SAMPLES:
            point = c[0] * (1 - u) * (1 - v) + c[1] * u * (1 - v) + c[2] * u * v + c[3] * (1 - u) * v
            inside += any(_point_in_polygon(point, outline) for outline in outlines)
    return inside < len(_SAMPLES) ** 2 / 2


def square_angle(segments: list[np.ndarray]) -> float:
    """The turn about up, in degrees, that lines the walls up with the page: the length-weighted mean wall direction,
    folded to a quarter turn so walls at right angles agree rather than cancel."""
    sum_cos = sum_sin = 0.0
    for ends in segments:
        dx, dz = ends[1, 0] - ends[0, 0], -(ends[1, 2] - ends[0, 2])  # the plan's (x, -z)
        length = math.hypot(dx, dz)
        angle = math.atan2(dz, dx) * 4  # a quarter turn becomes a full turn
        sum_cos += length * math.cos(angle)
        sum_sin += length * math.sin(angle)
    if sum_cos == 0 and sum_sin == 0:
        return 0.0
    return math.degrees(math.atan2(sum_sin, sum_cos) / 4)


def _plan_xy(points: np.ndarray, square_deg: float) -> np.ndarray:
    """Final-frame points as plan coordinates (x, -z) seen from above, turned by -square_deg so walls run along the axes."""
    a = math.radians(-square_deg)
    c, s = math.cos(a), math.sin(a)
    x, down = points[:, 0], -points[:, 2]
    return np.stack([c * x - s * down, s * x + c * down], axis=1)


def _r(values, digits: int = 3):
    return [round(float(v), digits) for v in values]


def build(room: dict) -> dict:
    """The plan as plain data: walls, openings and furniture in plan coordinates (metres), with sizes and the floor area."""
    if not isinstance(room, dict):
        raise ValueError("the room must be an object")
    walls = [surface_segment(w) for w in _items(room, "walls")]
    if not walls:
        raise ValueError("the room has no walls")
    square_deg = square_angle(walls)
    plan = {
        "source": "roomplan",
        "units": "m",
        "frame": "Final frame (up is -y) seen from above as (x, -z), y running down the page, turned about up by -square_deg.",
        "square_deg": round(square_deg, 2),
        "sections": [str(s["label"]) for s in _items(room, "sections") if s.get("label")],
    }
    for name in SURFACES:
        items = []
        for item in _items(room, name):
            flat = _plan_xy(surface_segment(item), square_deg)
            items.append(
                {
                    "category": _category(item),
                    "start": _r(flat[0]),
                    "end": _r(flat[1]),
                    "length_m": round(float(np.linalg.norm(flat[1] - flat[0])), 2),
                    "height_m": round(float(_dimensions(item)[1]), 2),
                    "confidence": _confidence(item),
                }
            )
        plan[name] = items
    objects = []
    for item in _items(room, "objects"):
        objects.append(
            {
                "category": _category(item),
                "corners": [_r(p) for p in _plan_xy(object_footprint(item), square_deg)],
                "size_m": _r(_dimensions(item), 2),
                "confidence": _confidence(item),
            }
        )
    plan["objects"] = objects
    floors = [_plan_xy(floor_polygon(f), square_deg) for f in _items(room, "floors") if f.get("polygonCorners")]
    plan["floors"] = [[_r(p) for p in floor] for floor in floors]
    plan["area_m2"] = round(sum(polygon_area(f) for f in floors), 1) if floors else None
    plan["wall_height_m"] = round(float(np.median([w["height_m"] for w in plan["walls"]])), 2)
    # The room's floor is the wall's inner face; without one, the walls themselves close the outline.
    outlines = [np.asarray(floor, dtype=np.float64) for floor in plan["floors"] if len(floor) >= 3] or _wall_loops(plan["walls"])
    warnings = []
    for item in plan["objects"]:
        item["outside_walls"] = _mostly_outside(np.asarray(item["corners"], dtype=np.float64), outlines)
        if item["outside_walls"]:
            warnings.append({"category": item["category"], "reason": "outside the walls"})
    plan["warnings"] = warnings
    return plan


# Ember, from design/tokens.json (kept literal: the job image does not carry the web client).
INK, PAGE, MUTED, DOOR, WINDOW = "#f4efe8", "#100f0d", "#b0aca6", "#ff6b6b", "#8fb4ff"
WARNING = "#ff4d4d"
FURNITURE = {"bed": "#7dd3c0", "sofa": "#ff8a65", "table": "#ffd166", "chair": "#ffd166", "storage": "#8fb4ff"}


def _label(value) -> str:
    """A label from the room as SVG text: everything is escaped, quotes included, so a strange label cannot break the
    drawing or run as script when the file is opened directly."""
    return escape(str(value), {'"': "&quot;", "'": "&apos;"})


def _fade(confidence: str) -> str:
    """Style attributes for a low- or medium-confidence item: fainter and dashed. High confidence draws as before."""
    if confidence == "low":
        return ' stroke-opacity="0.35" stroke-dasharray="3 5"'
    if confidence == "medium":
        return ' stroke-opacity="0.6" stroke-dasharray="6 5"'
    return ""


def _fill_opacity(confidence: str) -> str:
    return {"low": "0.06", "medium": "0.12"}.get(confidence, "0.2")


def to_svg(plan: dict, width: int = 900) -> str:
    """The plan as a self-contained SVG: walls with lengths, doors and windows, furniture boxes, area and a scale bar."""
    points = [p for name in SURFACES for item in plan[name] for p in (item["start"], item["end"])]
    points += [p for item in plan["objects"] for p in item["corners"]]
    points += [p for floor in plan["floors"] for p in floor]
    xs, zs = [p[0] for p in points], [p[1] for p in points]
    pad = 0.6
    x0, z0 = min(xs) - pad, min(zs) - pad
    k = width / (max(xs) + pad - x0)
    height = int((max(zs) + pad - z0) * k)
    X = lambda x: round((x - x0) * k, 1)  # noqa: E731
    Z = lambda z: round((z - z0) * k, 1)  # noqa: E731
    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height + 56}" font-family="-apple-system, Helvetica, sans-serif">',
        f'<rect width="100%" height="100%" fill="{PAGE}"/>',
    ]
    for floor in plan["floors"]:
        out.append(f'<polygon points="{" ".join(f"{X(p[0])},{Z(p[1])}" for p in floor)}" fill="{INK}" fill-opacity="0.04"/>')
    for item in plan["objects"]:
        colour = FURNITURE.get(item["category"], MUTED)
        confidence = item.get("confidence", "high")
        corners = item["corners"]
        cx, cz = sum(p[0] for p in corners) / 4, sum(p[1] for p in corners) / 4
        outside = item.get("outside_walls", False)
        outline = f'stroke="{WARNING}" stroke-width="2.5"' if outside else f'stroke="{colour}" stroke-width="1.5"'
        points = " ".join(f"{X(p[0])},{Z(p[1])}" for p in corners)
        out.append(
            f'<polygon class="object{" outside-walls" if outside else ""}" points="{points}" fill="{colour}" '
            f'fill-opacity="{_fill_opacity(confidence)}" {outline}{_fade(confidence)}/>'
        )
        out.append(f'<text x="{X(cx)}" y="{Z(cz) + 4}" text-anchor="middle" font-size="12" fill="{colour}">{_label(item["category"])}</text>')
        if outside:
            # A small marker on the box's top-left corner, so a plan glance still finds it when the box is faint.
            mx, mz = min(p[0] for p in corners), min(p[1] for p in corners)
            out.append(f'<circle class="outside-warning" cx="{X(mx)}" cy="{Z(mz)}" r="7" fill="{PAGE}" stroke="{WARNING}" stroke-width="1.5"/>')
            out.append(f'<text x="{X(mx)}" y="{Z(mz) + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="{WARNING}">!</text>')
    # Wall lengths run along their wall, just outside the room, so they never sit on a wall or a piece of furniture.
    middle = (sum(xs) / len(xs), sum(zs) / len(zs))
    for wall in plan["walls"]:
        (ax, az), (bx, bz) = wall["start"], wall["end"]
        out.append(
            f'<line class="wall" x1="{X(ax)}" y1="{Z(az)}" x2="{X(bx)}" y2="{Z(bz)}" stroke="{INK}" '
            f'stroke-width="6" stroke-linecap="round"{_fade(wall.get("confidence", "high"))}/>'
        )
        mx, mz = (ax + bx) / 2, (az + bz) / 2
        length = math.hypot(bx - ax, bz - az) or 1
        nx, nz = -(bz - az) / length, (bx - ax) / length
        if nx * (mx - middle[0]) + nz * (mz - middle[1]) < 0:
            nx, nz = -nx, -nz
        angle = math.degrees(math.atan2(bz - az, bx - ax))
        angle = angle - 180 if angle > 90 else angle + 180 if angle <= -90 else angle
        lx, lz = X(mx) + nx * 18, Z(mz) + nz * 18
        out.append(
            f'<text x="{lx:.1f}" y="{lz:.1f}" text-anchor="middle" dominant-baseline="middle" transform="rotate({angle:.1f} {lx:.1f} {lz:.1f})" '
            f'font-size="14" font-weight="600" fill="{INK}">{wall["length_m"]:.2f} m</text>'
        )
    for name, colour in (("doors", DOOR), ("windows", WINDOW), ("openings", MUTED)):
        for item in plan[name]:
            (ax, az), (bx, bz) = item["start"], item["end"]
            out.append(f'<line x1="{X(ax)}" y1="{Z(az)}" x2="{X(bx)}" y2="{Z(bz)}" stroke="{colour}" stroke-width="8"/>')
    area = f"{plan['area_m2']} m², " if plan.get("area_m2") else ""
    label = _label(", ".join(plan["sections"]) or "room")
    out.append(f'<text x="16" y="{height + 34}" font-size="13" fill="{MUTED}">{label}: {area}walls {plan["wall_height_m"]} m high · <tspan fill="{DOOR}">doors</tspan> · <tspan fill="{WINDOW}">windows</tspan> · RoomPlan</text>')
    out.append(f'<line x1="{width - 24 - k:.1f}" y1="{height + 40}" x2="{width - 24}" y2="{height + 40}" stroke="{INK}" stroke-width="2"/>')
    out.append(f'<text x="{width - 24 - k / 2:.1f}" y="{height + 32}" text-anchor="middle" font-size="12" fill="{MUTED}">1 m</text>')
    out.append("</svg>")
    return "\n".join(out)


def write(room_file: Path, output: Path) -> dict | None:
    """Writes floorplan.json and floorplan.svg into `output` and returns a short summary, or None without a usable room.
    Never raises: a floor plan is a bonus, and the scan is ready without one."""
    try:
        plan = build(json.loads(room_file.read_text()))
        output.mkdir(parents=True, exist_ok=True)
        (output / "floorplan.json").write_text(json.dumps(plan, indent=2))
        (output / "floorplan.svg").write_text(to_svg(plan))
    except Exception as error:  # noqa: BLE001 - the docstring's promise: whatever RoomPlan wrote, the scan still works
        print(f"floor plan skipped: {type(error).__name__}: {error}")
        return None
    return {
        "walls": len(plan["walls"]),
        "doors": len(plan["doors"]),
        "windows": len(plan["windows"]),
        "openings": len(plan["openings"]),
        "objects": len(plan["objects"]),
        "area_m2": plan["area_m2"],
        "wall_height_m": plan["wall_height_m"],
        "sections": plan["sections"],
        "square_deg": plan["square_deg"],
        "warnings": len(plan["warnings"]),
    }
