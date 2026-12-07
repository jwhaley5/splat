import logging
import math
import os
import time
from collections.abc import Callable
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from gsplat import export_splats
from gsplat.rendering import rasterization
from gsplat.strategy import DefaultStrategy

from .dataset import Scene, load_scene
from .dimensions import room_dimensions
from .preview import render_preview
from .frames import PipelineError
from .schedule import reached_cap, should_stop_early

log = logging.getLogger(__name__)

MAX_SIDE = int(os.environ.get("TRAIN_MAX_SIDE", "960"))
MAX_GAUSSIANS = int(os.environ.get("MAX_GAUSSIANS", "500000"))  # 0 means no cap
EARLY_STOP = os.environ.get("EARLY_STOP", "1") == "1"
DRAFT_STEPS = {int(item) for item in os.environ.get("DRAFT_STEPS", "").split(",") if item.strip()}
EVAL_EVERY = int(os.environ.get("EVAL_EVERY", "1000"))
SH_DEGREE = 3
# Defaults chosen from the 2026-12-06 experiments (docs/status-2026-12-06.md): a 500k cap trained 11x faster
# than uncapped, scored higher on held-out frames, and made a file 10x smaller.
SSIM_LAMBDA = 0.2
REFERENCE_STEPS = 30_000  # the schedule gsplat's defaults are tuned for
C0 = 0.28209479177387814


def rgb_to_sh(rgb: torch.Tensor) -> torch.Tensor:
    return (rgb - 0.5) / C0


def _gaussian_window(device) -> torch.Tensor:
    coords = torch.arange(11, dtype=torch.float32, device=device) - 5
    kernel = torch.exp(-(coords**2) / (2 * 1.5**2))
    kernel = kernel / kernel.sum()
    return (kernel[:, None] * kernel[None, :]).expand(3, 1, 11, 11).contiguous()


def ssim(x: torch.Tensor, y: torch.Tensor) -> torch.Tensor:
    """Mean structural similarity of two [B, 3, H, W] images in [0, 1]."""
    window = _gaussian_window(x.device)
    mu_x = F.conv2d(x, window, padding=5, groups=3)
    mu_y = F.conv2d(y, window, padding=5, groups=3)
    sigma_x = F.conv2d(x * x, window, padding=5, groups=3) - mu_x**2
    sigma_y = F.conv2d(y * y, window, padding=5, groups=3) - mu_y**2
    sigma_xy = F.conv2d(x * y, window, padding=5, groups=3) - mu_x * mu_y
    c1, c2 = 0.01**2, 0.03**2
    score = ((2 * mu_x * mu_y + c1) * (2 * sigma_xy + c2)) / (
        (mu_x**2 + mu_y**2 + c1) * (sigma_x + sigma_y + c2)
    )
    return score.mean()


def nearest_neighbor_scale(points: torch.Tensor) -> torch.Tensor:
    """Mean distance to the 3 nearest other points, which sets each Gaussian's starting size."""
    chunks = []
    for start in range(0, len(points), 4096):
        distances = torch.cdist(points[start : start + 4096], points)
        nearest = distances.topk(4, largest=False).values[:, 1:]
        chunks.append(nearest.mean(dim=1))
    return torch.cat(chunks)


def build_splats(scene: Scene, device: str):
    points = torch.from_numpy(scene.points).to(device)
    rgbs = torch.from_numpy(scene.colors.astype(np.float32) / 255.0).to(device)
    size = nearest_neighbor_scale(points).clamp_min(1e-6)
    count = len(points)
    sh = torch.zeros((count, (SH_DEGREE + 1) ** 2, 3), device=device)
    sh[:, 0, :] = rgb_to_sh(rgbs)
    parameters = {
        "means": (points, 1.6e-4 * scene.scale),
        "scales": (torch.log(size).unsqueeze(-1).repeat(1, 3), 5e-3),
        "quats": (torch.rand((count, 4), device=device), 1e-3),
        "opacities": (torch.logit(torch.full((count,), 0.1, device=device)), 5e-2),
        "sh0": (sh[:, :1, :], 2.5e-3),
        "shN": (sh[:, 1:, :], 2.5e-3 / 20),
    }
    splats = torch.nn.ParameterDict(
        {name: torch.nn.Parameter(value.contiguous()) for name, (value, _) in parameters.items()}
    )
    optimizers = {
        name: torch.optim.Adam(
            [{"params": splats[name], "lr": lr, "name": name}], eps=1e-15, betas=(0.9, 0.999)
        )
        for name, (_, lr) in parameters.items()
    }
    return splats, optimizers


def render(splats, view: dict, sh_degree: int):
    colors = torch.cat([splats["sh0"], splats["shN"]], 1)
    image, alpha, info = rasterization(
        means=splats["means"],
        quats=splats["quats"],
        scales=torch.exp(splats["scales"]),
        opacities=torch.sigmoid(splats["opacities"]),
        colors=colors,
        viewmats=torch.linalg.inv(view["camtoworld"])[None],
        Ks=view["K"][None],
        width=view["width"],
        height=view["height"],
        sh_degree=sh_degree,
        near_plane=0.01,
        far_plane=1e10,
        packed=False,
        absgrad=False,
        rasterize_mode="classic",
        render_mode="RGB",
    )
    return image, info


def to_device(views, device: str) -> list[dict]:
    return [
        {
            "image": torch.from_numpy(view.image).to(device),
            "K": torch.from_numpy(view.K).to(device),
            "camtoworld": torch.from_numpy(view.camtoworld).to(device),
            "width": view.image.shape[1],
            "height": view.image.shape[0],
        }
        for view in views
    ]


@torch.no_grad()
def evaluate(splats, views: list[dict]) -> float | None:
    if not views:
        return None
    scores = []
    for view in views:
        image, _ = render(splats, view, SH_DEGREE)
        target = view["image"].float()[None] / 255.0
        mse = F.mse_loss(image.clamp(0, 1), target)
        scores.append(float(-10.0 * torch.log10(mse.clamp_min(1e-10))))
    return sum(scores) / len(scores)


def load_ply(path: Path, device: str) -> dict:
    """Reads a splat written by `write_ply` back into the parameters `render` takes."""
    data = path.read_bytes()
    end = data.index(b"end_header\n") + len(b"end_header\n")
    names = [
        line.split()[2].decode()
        for line in data[:end].splitlines()
        if line.startswith(b"property float")
    ]
    count = int(next(line.split()[2] for line in data[:end].splitlines() if line.startswith(b"element vertex")))
    table = np.frombuffer(data, dtype=np.float32, count=count * len(names), offset=end).reshape(count, len(names))
    column = {name: index for index, name in enumerate(names)}

    def take(*fields: str) -> torch.Tensor:
        return torch.from_numpy(np.ascontiguousarray(table[:, [column[f] for f in fields]])).to(device)

    rest = sorted((name for name in names if name.startswith("f_rest_")), key=lambda name: int(name[7:]))
    shN = take(*rest).reshape(count, 3, len(rest) // 3).transpose(1, 2) if rest else torch.zeros((count, 0, 3), device=device)
    return {
        "means": take("x", "y", "z"),
        "scales": take("scale_0", "scale_1", "scale_2"),
        "quats": take("rot_0", "rot_1", "rot_2", "rot_3"),
        "opacities": take("opacity")[:, 0],
        "sh0": take("f_dc_0", "f_dc_1", "f_dc_2")[:, None, :],
        "shN": shN.contiguous(),
    }


def write_ply(splats, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    export_splats(
        means=splats["means"],
        scales=splats["scales"],
        quats=splats["quats"],
        opacities=splats["opacities"],
        sh0=splats["sh0"],
        shN=splats["shN"],
        format="ply",
        save_to=str(path),
    )


def train(
    dataset: Path,
    output: Path,
    steps: int,
    progress: Callable[[int, int], None] | None = None,
    on_draft: Callable[[int, Path], None] | None = None,
    metric: bool = False,
) -> dict:
    """Train a Gaussian splat from the COLMAP dataset and write output/scene.ply.

    `metric` says the dataset was aligned to ARKit, so the scene is in metres with up along -Y.
    """
    if not torch.cuda.is_available():
        raise PipelineError("No GPU is available for training.")
    device = "cuda"
    started = time.time()
    scene = load_scene(dataset, MAX_SIDE)
    train_views = to_device(scene.train, device)
    val_views = to_device(scene.val, device)
    splats, optimizers = build_splats(scene, device)

    factor = steps / REFERENCE_STEPS
    strategy = DefaultStrategy(
        refine_start_iter=max(1, int(500 * factor)),
        refine_stop_iter=max(2, int(15_000 * factor)),
        reset_every=max(10, int(3_000 * factor)),
        refine_every=max(5, int(100 * factor)),
        verbose=False,
    )
    strategy.check_sanity(splats, optimizers)
    state = strategy.initialize_state(scene_scale=scene.scale)
    scheduler = torch.optim.lr_scheduler.ExponentialLR(
        optimizers["means"], gamma=0.01 ** (1.0 / steps)
    )
    sh_interval = max(1, int(1000 * factor))
    generator = np.random.default_rng(42)
    loss_value = float("nan")
    curve: list[dict] = []
    scores: list[float] = []
    steps_run = steps
    stopped_early = False
    capped_at = None

    try:
        for step in range(steps):
            view = train_views[int(generator.integers(len(train_views)))]
            target = view["image"].float()[None] / 255.0
            image, info = render(splats, view, min(step // sh_interval, SH_DEGREE))
            strategy.step_pre_backward(
                params=splats, optimizers=optimizers, state=state, step=step, info=info
            )
            l1 = F.l1_loss(image, target)
            structure = 1.0 - ssim(image.permute(0, 3, 1, 2), target.permute(0, 3, 1, 2))
            loss = l1 * (1.0 - SSIM_LAMBDA) + structure * SSIM_LAMBDA
            loss.backward()
            for optimizer in optimizers.values():
                optimizer.step()
                optimizer.zero_grad(set_to_none=True)
            scheduler.step()
            strategy.step_post_backward(
                params=splats, optimizers=optimizers, state=state, step=step, info=info, packed=False
            )
            if step % 100 == 0:
                loss_value = float(loss.item())
                if not math.isfinite(loss_value):
                    raise PipelineError("Training diverged. Try a slower, steadier scan.")
            count = int(splats["means"].shape[0])
            if reached_cap(count, MAX_GAUSSIANS) and strategy.refine_stop_iter > step:
                strategy.refine_stop_iter = step  # stop adding Gaussians; training continues
                capped_at = step
            if step % 1000 == 0:
                point = {
                    "step": step,
                    "seconds": round(time.time() - started, 1),
                    "gaussians": count,
                    "loss": round(loss_value, 4),
                }
                if EARLY_STOP and step > 0 and step % EVAL_EVERY == 0:
                    scores.append(evaluate(splats, val_views) or 0.0)
                    point["val_psnr"] = round(scores[-1], 2)
                curve.append(point)
                if progress:
                    progress(step, steps)
                if EARLY_STOP and val_views and should_stop_early(scores, step, steps):
                    steps_run = step
                    stopped_early = True
                    break
            if on_draft and step in DRAFT_STEPS and step < steps - 1000:
                draft = output / "scene-draft.ply"
                write_ply(splats, draft)
                on_draft(step, draft)
    except torch.cuda.OutOfMemoryError:
        raise PipelineError("The scene was too large to train. Try a shorter scan.") from None

    psnr = evaluate(splats, val_views)
    write_ply(splats, output / "scene.ply")
    # Held-out views were never trained on, so the picture is an honest look at the splat.
    has_preview = render_preview(render, splats, val_views or train_views, output, SH_DEGREE, metric)
    try:
        dimensions = room_dimensions(
            splats["means"].detach().cpu().numpy(),
            torch.sigmoid(splats["opacities"]).detach().cpu().numpy(),
            metric,
        )
    except Exception:  # noqa: BLE001 - a size is a nicety; never lose a trained splat over it
        log.exception("Could not measure the scanned space")
        dimensions = None
    return {
        "dimensions": dimensions,
        "has_preview": has_preview,
        "train_steps": steps,
        "steps_run": steps_run,
        "stopped_early": stopped_early,
        "gaussian_cap": MAX_GAUSSIANS or None,
        "capped_at_step": capped_at,
        "train_max_side": MAX_SIDE,
        "curve": curve,
        "gaussians": int(splats["means"].shape[0]),
        "train_views": len(train_views),
        "val_views": len(val_views),
        "val_psnr": None if psnr is None else round(psnr, 2),
        "final_loss": round(loss_value, 4),
        "train_seconds": round(time.time() - started),
        "splat_bytes": (output / "scene.ply").stat().st_size,
        "torch_version": torch.__version__,
    }
