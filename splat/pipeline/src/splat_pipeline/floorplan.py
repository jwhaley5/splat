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

import numpy as np

from .align import FINAL_FROM_ARKIT

SURFACES = ("walls", "doors", "windows", "openings")


def _matrix(values) -> np.ndarray:
    """A 4x4 transform from RoomPlan's 16 numbers, which are column-major (simd_float4x4 as columns)."""
    m = np.asarray(values, dtype=np.float64)
    if m.shape != (16,) or not np.all(np.isfinite(m)):
        raise ValueError("a transform must be 16 finite numbers")
    return m.reshape(4, 4).T


def _to_final(points: np.ndarray) -> np.ndarray:
    return points @ FINAL_FROM_ARKIT.T


def _category(item: dict) -> str:
    """RoomPlan encodes a category as a one-key object, e.g. {"door": {"isOpen": false}}."""
    category = item.get("category")
    if isinstance(category, dict) and category:
        return next(iter(category))
    return str(category) if category else "unknown"


def surface_segment(item: dict) -> np.ndarray:
    """A wall, door, window or opening as its bottom edge's two ends in the final frame, shape (2, 3)."""
    m = _matrix(item["transform"])
    half = float(item["dimensions"][0]) / 2
    centre, along = m[:3, 3], m[:3, 0]
    ends = np.stack([centre - along * half, centre + along * half])
    return _to_final(ends)


def object_footprint(item: dict) -> np.ndarray:
    """A piece of furniture's box seen from above: four corners in the final frame, shape (4, 3)."""
    m = _matrix(item["transform"])
    hx, hz = float(item["dimensions"][0]) / 2, float(item["dimensions"][2]) / 2
    centre, ax, az = m[:3, 3], m[:3, 0], m[:3, 2]
    corners = np.stack([centre + ax * sx * hx + az * sz * hz for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    return _to_final(corners)


def floor_polygon(item: dict) -> np.ndarray:
    """A floor's outline in the final frame. Its corners are given in the floor's own plane (x and y of its transform)."""
    m = _matrix(item["transform"])
    corners = np.asarray(item.get("polygonCorners") or [], dtype=np.float64).reshape(-1, 3)
    world = m[:3, 3] + corners[:, :1] * m[:3, 0] + corners[:, 1:2] * m[:3, 1]
    return _to_final(world)


def polygon_area(points: np.ndarray) -> float:
    """Shoelace area of a closed outline given as (x, z) points."""
    if len(points) < 3:
        return 0.0
    x, z = points[:, 0], points[:, 1]
    return abs(float(np.dot(x, np.roll(z, -1)) - np.dot(z, np.roll(x, -1)))) / 2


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
    walls = [surface_segment(w) for w in room.get("walls", [])]
    if not walls:
        raise ValueError("the room has no walls")
    square_deg = square_angle(walls)
    plan = {
        "source": "roomplan",
        "units": "m",
        "frame": "Final frame (up is -y) seen from above as (x, -z), y running down the page, turned about up by -square_deg.",
        "square_deg": round(square_deg, 2),
        "sections": [str(s.get("label")) for s in room.get("sections", []) if s.get("label")],
    }
    for name in SURFACES:
        items = []
        for item in room.get(name, []):
            ends = surface_segment(item)
            flat = _plan_xy(ends, square_deg)
            items.append(
                {
                    "category": _category(item),
                    "start": _r(flat[0]),
                    "end": _r(flat[1]),
                    "length_m": round(float(np.linalg.norm(flat[1] - flat[0])), 2),
                    "height_m": round(float(item["dimensions"][1]), 2),
                }
            )
        plan[name] = items
    plan["objects"] = [
        {
            "category": _category(item),
            "corners": [_r(p) for p in _plan_xy(object_footprint(item), square_deg)],
            "size_m": _r(item["dimensions"], 2),
        }
        for item in room.get("objects", [])
    ]
    floors = [_plan_xy(floor_polygon(f), square_deg) for f in room.get("floors", []) if f.get("polygonCorners")]
    plan["floors"] = [[_r(p) for p in floor] for floor in floors]
    plan["area_m2"] = round(sum(polygon_area(f) for f in floors), 1) if floors else None
    plan["wall_height_m"] = round(float(np.median([w["height_m"] for w in plan["walls"]])), 2)
    return plan


# Ember, from design/tokens.json (kept literal: the job image does not carry the web client).
INK, PAGE, MUTED, DOOR, WINDOW = "#f4efe8", "#100f0d", "#b0aca6", "#ff6b6b", "#8fb4ff"
FURNITURE = {"bed": "#7dd3c0", "sofa": "#ff8a65", "table": "#ffd166", "chair": "#ffd166", "storage": "#8fb4ff"}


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
        corners = item["corners"]
        cx, cz = sum(p[0] for p in corners) / 4, sum(p[1] for p in corners) / 4
        out.append(f'<polygon points="{" ".join(f"{X(p[0])},{Z(p[1])}" for p in corners)}" fill="{colour}" fill-opacity="0.2" stroke="{colour}" stroke-width="1.5"/>')
        out.append(f'<text x="{X(cx)}" y="{Z(cz) + 4}" text-anchor="middle" font-size="12" fill="{colour}">{item["category"]}</text>')
    # Wall lengths run along their wall, just outside the room, so they never sit on a wall or a piece of furniture.
    middle = (sum(xs) / len(xs), sum(zs) / len(zs))
    for wall in plan["walls"]:
        (ax, az), (bx, bz) = wall["start"], wall["end"]
        out.append(f'<line x1="{X(ax)}" y1="{Z(az)}" x2="{X(bx)}" y2="{Z(bz)}" stroke="{INK}" stroke-width="6" stroke-linecap="round"/>')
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
    label = ", ".join(plan["sections"]) or "room"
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
    except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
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
    }
