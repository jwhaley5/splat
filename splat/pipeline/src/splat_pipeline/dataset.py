from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
import pycolmap

from .frames import PipelineError


@dataclass
class View:
    name: str
    image: np.ndarray  # H x W x 3, uint8, RGB, undistorted
    K: np.ndarray  # 3 x 3, for the resized image
    camtoworld: np.ndarray  # 4 x 4


@dataclass
class Scene:
    train: list[View]
    val: list[View]
    points: np.ndarray  # N x 3
    colors: np.ndarray  # N x 3, uint8
    scale: float


def distortion(camera) -> np.ndarray:
    """OpenCV distortion coefficients for the COLMAP camera models the pipeline produces."""
    model = camera.model.name
    params = list(camera.params)
    if model in ("SIMPLE_PINHOLE", "PINHOLE"):
        return np.zeros(4)
    if model == "SIMPLE_RADIAL":
        return np.array([params[3], 0.0, 0.0, 0.0])
    if model == "RADIAL":
        return np.array([params[3], params[4], 0.0, 0.0])
    if model == "OPENCV":
        return np.array([params[4], params[5], params[6], params[7]])
    raise PipelineError(f"Unsupported camera model {model}.")


def scene_scale(camtoworlds: list[np.ndarray]) -> float:
    centers = np.stack([pose[:3, 3] for pose in camtoworlds])
    spread = np.linalg.norm(centers - centers.mean(axis=0), axis=1).max()
    return float(max(spread, 1e-3) * 1.1)


def split_holdout(items: list, every: int) -> tuple[list, list]:
    """Hold out every `every`-th item for evaluation. A tiny scene keeps everything for training."""
    if len(items) < every * 2:
        return list(items), []
    val = [item for index, item in enumerate(items) if index % every == 0]
    train = [item for index, item in enumerate(items) if index % every != 0]
    return train, val


def load_scene(dataset: Path, max_side: int, holdout_every: int = 8) -> Scene:
    """Read the COLMAP model and frames written by the COLMAP stage."""
    model = pycolmap.Reconstruction(str(dataset / "sparse" / "0"))
    views: list[View] = []
    for image in sorted(model.images.values(), key=lambda item: item.name):
        camera = model.cameras[image.camera_id]
        raw = cv2.imread(str(dataset / "images" / image.name), cv2.IMREAD_COLOR)
        if raw is None:
            raise PipelineError(f"Frame {image.name} is missing.")
        K = np.array(camera.calibration_matrix(), dtype=np.float64)
        coefficients = distortion(camera)
        if np.any(coefficients):
            raw = cv2.undistort(raw, K, coefficients)
        scale = min(1.0, max_side / max(raw.shape[:2]))
        if scale < 1.0:
            size = (round(raw.shape[1] * scale), round(raw.shape[0] * scale))
            raw = cv2.resize(raw, size, interpolation=cv2.INTER_AREA)
            K[:2] *= scale
        world_to_cam = np.eye(4)
        world_to_cam[:3, :4] = image.cam_from_world().matrix()
        views.append(
            View(
                name=image.name,
                image=cv2.cvtColor(raw, cv2.COLOR_BGR2RGB),
                K=K.astype(np.float32),
                camtoworld=np.linalg.inv(world_to_cam).astype(np.float32),
            )
        )
    if len(views) < 10:
        raise PipelineError("Too few frames lined up to train a splat.")

    points = [p for p in model.points3D.values() if p.error < 3.0]
    if len(points) < 100:
        raise PipelineError("Too few 3D points were found to start training.")
    train, val = split_holdout(views, holdout_every)
    return Scene(
        train=train,
        val=val,
        points=np.array([p.xyz for p in points], dtype=np.float32),
        colors=np.array([p.color for p in points], dtype=np.uint8),
        scale=scene_scale([view.camtoworld for view in train]),
    )
