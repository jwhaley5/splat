"""A still picture of a trained splat, so the app's scan list can show what each scan is.

The picture is rendered from one of the scan's own held-out camera views in the middle of the recording, so it looks
the way the scan was filmed and cannot land inside a wall. Of a few candidates, the half whose renders match their real
frames worst are dropped (floaters), and of the rest the widest view wins, so the picture shows the room rather than
a close-up. Training frames are in the camera sensor's orientation, so a scan aligned to ARKit is turned until world
up points to the top of the picture. It is a nicety: any failure is logged and the job carries on without a preview.
"""

import logging
from pathlib import Path

import numpy as np

log = logging.getLogger(__name__)

PREVIEW_WIDTH = 1080
THUMB_WIDTH = 320
JPEG_QUALITY = 82


def choose_view(count: int) -> int | None:
    """The view nearest the middle of the recording (views are in recording order). None when there are none."""
    if count <= 0:
        return None
    return count // 2


def candidate_views(count: int, most: int = 7) -> list[int]:
    """Evenly spaced views across the middle half of the recording, where the scan is usually best covered."""
    if count <= 0:
        return []
    start, end = count // 4, max(count // 4 + 1, (3 * count) // 4)
    step = max(1, (end - start) // most)
    return list(range(start, end, step))[:most]


def upright_turns(camtoworld: np.ndarray, up: np.ndarray) -> int:
    """Quarter turns counter-clockwise (as `np.rot90` counts them) that put world `up` at the top of the picture.

    The camera's columns are its axes in the world: x points right in the picture and y points down.
    """
    right = float(np.dot(up, camtoworld[:3, 0]))
    down = float(np.dot(up, camtoworld[:3, 1]))
    if -down >= abs(right):
        return 0
    if down >= abs(right):
        return 2
    return 1 if right > 0 else 3


def median_depth(points: np.ndarray, camtoworld: np.ndarray, K: np.ndarray, width: int, height: int) -> float:
    """Median distance along the view of the points the camera sees. Larger means a wider, more telling view."""
    world_to_camera = np.linalg.inv(camtoworld)
    camera = points @ world_to_camera[:3, :3].T + world_to_camera[:3, 3]
    z = camera[:, 2]
    ahead = z > 1e-3
    if not ahead.any():
        return 0.0
    u = K[0, 0] * camera[ahead, 0] / z[ahead] + K[0, 2]
    v = K[1, 1] * camera[ahead, 1] / z[ahead] + K[1, 2]
    seen = (u >= 0) & (u < width) & (v >= 0) & (v < height)
    return float(np.median(z[ahead][seen])) if seen.any() else 0.0


def pick_view(scores: list[float], depths: list[float]) -> int:
    """Index of the widest view among those whose render matches its real frame at least as well as the median."""
    cut = float(np.median(scores))
    good = [index for index, score in enumerate(scores) if score >= cut]
    return max(good, key=lambda index: depths[index])


def scaled_intrinsics(K: np.ndarray, width: int, height: int, target_width: int) -> tuple[np.ndarray, int, int]:
    """Camera intrinsics and size for rendering the same view `target_width` pixels wide."""
    factor = target_width / width
    scaled = K.astype(np.float32).copy()
    scaled[0, :] *= factor
    scaled[1, :] *= factor
    return scaled, target_width, max(1, round(height * factor))


def resized(image: np.ndarray, width: int) -> np.ndarray:
    """An RGB uint8 image resized to `width`, keeping its aspect ratio."""
    import cv2

    height = max(1, round(image.shape[0] * width / image.shape[1]))
    return cv2.resize(image, (width, height), interpolation=cv2.INTER_AREA)


def write_jpeg(image: np.ndarray, path: Path) -> None:
    import cv2

    path.parent.mkdir(parents=True, exist_ok=True)
    ok = cv2.imwrite(str(path), cv2.cvtColor(image, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY])
    if not ok:
        raise OSError(f"could not write {path}")


def render_preview(render, splats, views: list[dict], output: Path, sh_degree: int, metric: bool = False) -> bool:
    """Writes output/preview.jpg and output/thumb.jpg. Returns whether it did; never raises.

    `render(splats, view, sh_degree)` is the training renderer; `views` are device views from training, with their
    real frames. `metric` says the scene is aligned to ARKit, so up is -Y and the picture can be turned upright.
    """
    try:
        import torch

        candidates = candidate_views(len(views))
        if not candidates:
            return False

        def score(view: dict) -> float:
            with torch.no_grad():
                image, _ = render(splats, view, sh_degree)
            target = view["image"].float()[None] / 255.0
            return -float(torch.mean((image.clamp(0, 1) - target) ** 2))

        means = splats["means"].detach()
        sample = means[torch.randperm(means.shape[0], device=means.device)[:20_000]].cpu().numpy()
        scores = [score(views[index]) for index in candidates]
        depths = [
            median_depth(
                sample,
                views[index]["camtoworld"].detach().cpu().numpy(),
                views[index]["K"].detach().cpu().numpy(),
                views[index]["width"],
                views[index]["height"],
            )
            for index in candidates
        ]
        view = views[candidates[pick_view(scores, depths)]]
        K, width, height = scaled_intrinsics(
            view["K"].detach().cpu().numpy(), view["width"], view["height"], PREVIEW_WIDTH
        )
        target = {
            "K": torch.from_numpy(K).to(view["K"].device),
            "camtoworld": view["camtoworld"],
            "width": width,
            "height": height,
        }
        with torch.no_grad():
            image, _ = render(splats, target, sh_degree)
        pixels = (image[0].clamp(0, 1) * 255).round().to(torch.uint8).cpu().numpy()
        if metric:
            turns = upright_turns(view["camtoworld"].detach().cpu().numpy(), np.array([0.0, -1.0, 0.0]))
            pixels = np.ascontiguousarray(np.rot90(pixels, turns))
        # Upright pictures can be tall; keep the long side at PREVIEW_WIDTH either way.
        if pixels.shape[1] < pixels.shape[0]:
            pixels = resized(pixels, round(PREVIEW_WIDTH * pixels.shape[1] / pixels.shape[0]))
        write_jpeg(pixels, output / "preview.jpg")
        write_jpeg(resized(pixels, THUMB_WIDTH), output / "thumb.jpg")
        return True
    except Exception:  # noqa: BLE001 - a picture is a nicety; never fail the job over it
        log.exception("Could not render the preview")
        return False
