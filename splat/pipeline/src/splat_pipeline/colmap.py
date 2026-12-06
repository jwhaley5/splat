import json
import os
from pathlib import Path

import pycolmap

from .align import align_reconstruction

from .frames import PipelineError


def reconstruct(
    images: Path,
    work: Path,
    min_registered_ratio: float,
    frame_times: dict[str, float] | None = None,
    poses: Path | None = None,
) -> dict:
    """Run COLMAP and write the best model to work/sparse/0, ready for training."""
    database = work / "database.db"
    models = work / "models"
    models.mkdir()
    threads = os.cpu_count() or 4

    device = pycolmap.Device.auto  # the CUDA build of pycolmap uses the GPU when there is one
    extraction = pycolmap.FeatureExtractionOptions()
    extraction.num_threads = threads
    pycolmap.extract_features(
        database,
        images,
        camera_mode=pycolmap.CameraMode.SINGLE,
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

    sparse = work / "sparse" / "0"
    sparse.mkdir(parents=True)
    model.write(sparse)
    frame = {"metric_scale": alignment is not None, "up_axis": "-y" if alignment is not None else None}
    # Travels with the saved dataset, so a reused dataset still knows whether it is in metres.
    (work / "sparse" / "alignment.json").write_text(json.dumps(frame))
    return {
        "aligned_to_arkit": alignment is not None,
        **frame,
        "align_scale": None if alignment is None else round(alignment.scale, 4),
        "align_rmse_m": None if alignment is None else round(alignment.rmse, 3),
        "align_frames": None if alignment is None else alignment.inliers,
        "align_error": align_error,
        "registered_frames": registered,
        "total_frames": total,
        "registered_ratio": round(ratio, 3),
        "points_3d": model.num_points3D(),
        "candidate_models": len(reconstructions),
        "selected_model": model_id,
        "pycolmap_version": pycolmap.__version__,
        "colmap_gpu": bool(getattr(pycolmap, "has_cuda", False)),
    }
