"""Draws Splat Studio's brand art from design/tokens.json: the app icon, the brand mark and the splat star.

The splat star is a sum of soft, elongated Gaussian petals (a nod to Gaussian splats) coloured by density, from the
main colour at the edge to a warm white core, with accent sparks; the mark puts it inside viewfinder corners.
Run from anywhere:

    uv run --no-project --with pillow --with numpy python design/brand/generate_brand.py
"""

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
TOKENS = json.loads((ROOT / "design/tokens.json").read_text())
COLORS = TOKENS["colors"]
PHONE = TOKENS["phone"]
APP = ROOT / "SplatStudio"
SUPERSAMPLE = 2


def rgb(hex_value):
    value = hex_value.lstrip("#")
    return np.array([int(value[i : i + 2], 16) for i in (0, 2, 4)], dtype=np.float64) / 255.0


def mix(a, b, t):
    return a * (1 - t) + b * t


# Outer petals: angle (degrees, 0 = right, clockwise), length as a share of the canvas, width as a share of the length
# and weight. Deliberately uneven in angle, length and softness, so it reads as a splat and never as a regular star.
PETALS = [
    (-131, 0.34, 0.30, 0.85),
    (-71, 0.27, 0.34, 0.70),
    (-12, 0.36, 0.28, 0.90),
    (47, 0.25, 0.38, 0.65),
    (109, 0.32, 0.31, 0.80),
    (176, 0.26, 0.36, 0.60),
]
# A brighter three-lobed centre, as in the original artwork; the accent sparks sit near its tips.
INNER = [(-150, 0.15), (-28, 0.14), (92, 0.15)]
SPARKS = [(-0.068, -0.040), (0.066, -0.032), (-0.004, 0.072)]


def star_layers(size, scale=1.0):
    """Density and accent amount of the star on a size x size grid, centred, `scale` of the canvas."""
    coords = (np.arange(size) + 0.5) / size - 0.5
    x, y = np.meshgrid(coords, coords)
    x, y = x / scale, y / scale
    rotation = math.radians(-12)
    def petal(angle, length, width, centre=0.42):
        a = math.radians(angle) + rotation
        cx, cy = math.cos(a) * length * centre, math.sin(a) * length * centre
        dx, dy = x - cx, y - cy
        along = dx * math.cos(a) + dy * math.sin(a)
        across = -dx * math.sin(a) + dy * math.cos(a)
        return np.exp(-0.5 * ((along / (length * 0.38)) ** 2 + (across / (length * width * 0.42)) ** 2))

    density = sum(weight * petal(angle, length, width) for angle, length, width, weight in PETALS)
    density += sum(0.32 * petal(angle, length, 0.55, centre=0.35) for angle, length in INNER)
    density += 0.18 * np.exp(-0.5 * ((x**2 + y**2) / 0.05**2))
    sparks = sum(np.exp(-0.5 * (((x - sx) ** 2 + (y - sy) ** 2) / 0.016**2)) for sx, sy in SPARKS)
    # A tone curve rather than a clip: one petal lands near the middle of the ramp and only the overlapping centre
    # approaches white, so nothing plateaus into a flat blob.
    return 1 - np.exp(-density * 1.05), np.clip(sparks, 0, 1)


def star_rgba(size, scale=1.0):
    """The star as premultiplied colour and alpha."""
    density, sparks = star_layers(size, scale)
    deep, main, light = rgb(PHONE["primary-pressed"]), rgb(COLORS["primary"]), rgb(PHONE["primary-light"])
    core, accent = np.array([1.0, 0.97, 0.92]), rgb(COLORS["accent"])
    d = density[..., None]
    # Edge to core: deep amber, amber, light amber, warm white.
    colour = np.where(d < 0.4, mix(deep, main, d / 0.4), np.where(d < 0.82, mix(main, light, (d - 0.4) / 0.42), mix(light, core, np.clip((d - 0.82) / 0.16, 0, 1) ** 1.5)))
    colour = mix(colour, accent, sparks[..., None] * 0.75)
    alpha = np.clip(density * 1.7, 0, 1) ** 1.2
    return colour, alpha


def corners_alpha(size, inset=0.203, arm=0.178, stroke=0.035, radius=0.09):
    """Viewfinder corners: four rounded L brackets with round caps, as coverage from 0 to 1."""
    px = 1.0 / size
    coords = (np.arange(size) + 0.5) / size
    x, y = np.meshgrid(coords, coords)
    # Fold into the top-left corner so one bracket draws all four.
    fx, fy = np.minimum(x, 1 - x), np.minimum(y, 1 - y)
    edge = inset + stroke / 2  # centre line of the stroke
    r = radius
    # Distance to the bracket's centre line: a quarter circle joining a horizontal and a vertical arm.
    cx, cy = edge + r, edge + r
    in_arc = (fx < cx) & (fy < cy)
    dist_arc = np.abs(np.hypot(fx - cx, fy - cy) - r)
    end = edge + arm
    dist_h = np.where(fx <= end, np.abs(fy - edge), np.hypot(fx - end, fy - edge))
    dist_v = np.where(fy <= end, np.abs(fx - edge), np.hypot(fx - edge, fy - end))
    dist_h = np.where(fx < cx, np.inf, dist_h)
    dist_v = np.where(fy < cy, np.inf, dist_v)
    dist = np.where(in_arc, dist_arc, np.minimum(dist_h, dist_v))
    return np.clip((stroke / 2 - dist) / px + 0.5, 0, 1)


def to_image(colour, alpha, size):
    """Downsamples a supersampled premultiplied image to `size` and returns an RGBA PIL image."""
    rgba = np.dstack([colour * alpha[..., None], alpha])
    image = Image.fromarray((np.clip(rgba, 0, 1) * 255).round().astype(np.uint8), "RGBA")
    image = image.resize((size, size), Image.LANCZOS)
    # Un-premultiply for PNG.
    data = np.asarray(image).astype(np.float64) / 255
    a = data[..., 3:4]
    data[..., :3] = np.where(a > 0, data[..., :3] / np.maximum(a, 1e-6), 0)
    return Image.fromarray((np.clip(data, 0, 1) * 255).round().astype(np.uint8), "RGBA")


def draw_mark(size, with_background):
    big = size * SUPERSAMPLE
    star_colour, star_alpha = star_rgba(big, scale=0.72)
    corner = corners_alpha(big)
    corner_colour = rgb(COLORS["base-content"])
    if with_background:
        # Warm charcoal, a little lighter in the middle so the icon has depth on the home screen.
        coords = (np.arange(big) + 0.5) / big - 0.5
        x, y = np.meshgrid(coords, coords)
        glow = np.clip(1 - np.hypot(x, y) / 0.62, 0, 1)[..., None]
        colour = mix(rgb(COLORS["base-100"]), rgb(COLORS["base-300"]), glow * 0.9)
        colour = mix(colour, star_colour, star_alpha[..., None])
        colour = mix(colour, corner_colour, corner[..., None])
        image = Image.fromarray((np.clip(colour, 0, 1) * 255).round().astype(np.uint8), "RGB")
        return image.resize((size, size), Image.LANCZOS)
    alpha = 1 - (1 - star_alpha) * (1 - corner)
    colour = mix(star_colour * star_alpha[..., None], corner_colour, corner[..., None])
    colour = np.where(alpha[..., None] > 0, colour / np.maximum(alpha[..., None], 1e-6), 0)
    return to_image(colour, alpha, size)


def draw_star(size):
    big = size * SUPERSAMPLE
    colour, alpha = star_rgba(big, scale=1.0)
    return to_image(colour, alpha, size)


def main():
    icon = APP / "ios/SplatStudio/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png"
    draw_mark(1024, with_background=True).save(icon, optimize=True)  # opaque: the App Store refuses alpha
    print(f"wrote {icon.relative_to(ROOT)}")
    brand = APP / "src/assets/brand"
    for suffix, factor in (("", 1), ("@2x", 2), ("@3x", 3)):
        draw_mark(160 * factor, with_background=False).save(brand / f"mark{suffix}.png", optimize=True)
        draw_star(320 * factor).save(brand / f"splat{suffix}.png", optimize=True)
    print(f"wrote {brand.relative_to(ROOT)}/mark*.png and splat*.png")
    # The launch screen (Info.plist UILaunchScreen): the mark on the page colour, so the app opens in Ember.
    assets = APP / "ios/SplatStudio/Assets.xcassets"
    for suffix, factor in (("", 1), ("@2x", 2), ("@3x", 3)):
        draw_mark(120 * factor, with_background=False).save(assets / f"LaunchMark.imageset/LaunchMark{suffix}.png", optimize=True)
    r, g, b = (rgb(COLORS["base-100"]) * 1000).round() / 1000
    colorset = {
        "colors": [{"color": {"color-space": "srgb", "components": {"alpha": "1.000", "blue": f"{b:.3f}", "green": f"{g:.3f}", "red": f"{r:.3f}"}}, "idiom": "universal"}],
        "info": {"author": "xcode", "version": 1},
    }
    (assets / "LaunchBackground.colorset/Contents.json").write_text(json.dumps(colorset, indent=2) + "\n")
    print(f"wrote {assets.relative_to(ROOT)}/LaunchMark.imageset and LaunchBackground.colorset")
    # The web client's favicon, from the same mark.
    favicon = ROOT / "web/public/favicon.png"
    favicon.parent.mkdir(exist_ok=True)
    draw_mark(256, with_background=True).save(favicon, optimize=True)
    print(f"wrote {favicon.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
