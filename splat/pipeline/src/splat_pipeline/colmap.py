import json
import math
import os
from pathlib import Path

import pycolmap

from .align import align_reconstruction, level_reconstruction

from .frames import PipelineError
from .lens import FocalPrior


def reconstruct(
    images: Path,
    work: Path,
    min_registered_ratio: float,
    frame_times: dict[str, float] | None = None,
    poses: Path | None = None,
    focal_prior: FocalPrior | None = None,
) -> dict:
    """Run COLMAP and write the best model to work/sparse/0, ready for training.

    `focal_prior` seeds the shared camera's focal length; bundle adjustment still refines it.
    """
    database = work / "database.db"
    models = work / "models"
    models.mkdir()
    threads = os.cpu_count() or 4

    device = pycolmap.Device.auto  # the CUDA build of pycolmap uses the GPU when there is one
    extraction = pycolmap.FeatureExtractionOptions()
    extraction.num_threads = threads
    reader = pycolmap.ImageReaderOptions()
    if focal_prior is not None:
        reader.camera_model = "SIMPLE_RADIAL"
        reader.camera_params = focal_prior.colmap_params()
    pycolmap.extract_features(
        database,
        images,
        camera_mode=pycolmap.CameraMode.SINGLE,
        reader_options=reader,
        extraction_options=extraction,
        device=device,
    )

    matching = pycolmap.FeatureMatchingOptions()
    matching.num_threads = threads
    pycolmap.match_exhaustive(database, matching_options=matching, device=device)

    mapping = pycolmap.IncrementalPipelineOptions()
    mapping.num_threads = threads
    reconstructions = pycolmap.incremental_mapping(database, images, models, options=mapping)
    if not reconstructions:
        raise PipelineError(
            "The room could not be reconstructed. Try filming slower, with more overlap and more light."
        )

    model_id, model = max(reconstructions.items(), key=lambda item: item[1].num_reg_images())
    total = len(list(images.glob("frame_*.jpg")))
    registered = model.num_reg_images()
    ratio = registered / total
    if ratio < min_registered_ratio:
        raise PipelineError(
            f"Only {registered} of {total} frames lined up ({ratio:.0%}). "
            "Try filming slower, keeping more of the room in view, and avoiding blank walls."
        )

    alignment = None
    align_error = None
    if poses is not None and frame_times:
        try:
            alignment = align_reconstruction(model, frame_times, poses)
        except Exception as error:  # noqa: BLE001 - alignment is optional; never lose the reconstruction over it
            align_error = f"{type(error).__name__}: {error}"

    # Without ARKit, COLMAP's frame is tilted however the first frames were held. Stand it upright from
    # the cameras themselves; this fixes "up" but not the scale, which stays in model units.
    level = None
    level_error = None
    if alignment is None:
        try:
            level = level_reconstruction(model)
        except Exception as error:  # noqa: BLE001 - leveling is optional; never lose the reconstruction over it
            level_error = f"{type(error).__name__}: {error}"

    sparse = work / "sparse" / "0"
    sparse.mkdir(parents=True)
    model.write(sparse)
    camera = next(iter(model.cameras.values()))
    focal = camera.mean_focal_length()
    upright = alignment is not None or level is not None
    frame = {"metric_scale": alignment is not None, "up_axis": "-y" if upright else None}
    # Travels with the saved dataset, so a reused dataset still knows whether it is in metres.
    (work / "sparse" / "alignment.json").write_text(json.dumps(frame))
    return {
        "aligned_to_arkit": alignment is not None,
        **frame,
        "align_scale": None if alignment is None else round(alignment.scale, 4),
        "align_rmse_m": None if alignment is None else round(alignment.rmse, 3),
        "align_frames": None if alignment is None else alignment.inliers,
        "align_error": align_error,
        "leveled_from_cameras": level is not None,
        "level_method": None if level is None else level.method,
        "level_tilt_deg": None if level is None else round(level.tilt_deg, 1),
        "level_error": level_error,
        "registered_frames": registered,
        "total_frames": total,
        "registered_ratio": round(ratio, 3),
        "points_3d": model.num_points3D(),
        "mean_reprojection_error_px": round(model.compute_mean_reprojection_error(), 4),
        "focal_prior_source": None if focal_prior is None else focal_prior.source,
        "focal_prior_px": None if focal_prior is None else round(focal_prior.focal, 2),
        "focal_final_px": round(focal, 2),
        # The view across the frame's long side that COLMAP settled on, comparable across frame sizes.
        "fov_final_deg": round(math.degrees(2 * math.atan(max(camera.width, camera.height) / 2 / focal)), 2),
        "candidate_models": len(reconstructions),
        "selected_model": model_id,
        "pycolmap_version": pycolmap.__version__,
        "colmap_gpu": bool(getattr(pycolmap, "has_cuda", False)),
    }
