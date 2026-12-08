import json

import cv2
import numpy as np

from splat_pipeline import experiment
from splat_pipeline.frames import PipelineError


def test_an_arm_that_cannot_reconstruct_is_recorded_not_raised(tmp_path, monkeypatch):
    def fail(*_args, **_kwargs):
        raise PipelineError("The room could not be reconstructed.")

    monkeypatch.setattr(experiment.colmap, "reconstruct", fail)
    arm = experiment.run_arm("prior", tmp_path / "images", tmp_path / "prior", None, {}, None, 0, 0.4)
    assert arm == {"arm": "prior", "failed": "The room could not be reconstructed."}


def test_an_arm_passes_its_prior_and_no_minimum_to_colmap(tmp_path, monkeypatch):
    seen = {}

    def reconstruct(images, work, min_ratio, frame_times, poses, prior):
        seen.update(min_ratio=min_ratio, prior=prior)
        return {"registered_ratio": 0.3}

    monkeypatch.setattr(experiment.colmap, "reconstruct", reconstruct)
    arm = experiment.run_arm("prior", tmp_path / "images", tmp_path / "prior", "the prior", {}, None, 0, 0.4)
    assert seen == {"min_ratio": 0.0, "prior": "the prior"}
    assert arm["passes_production_minimum"] is False


def test_fov_override_stands_in_for_a_missing_lens_file(tmp_path, monkeypatch):
    images = tmp_path / "images"
    images.mkdir()
    cv2.imwrite(str(images / "frame_000001.jpg"), np.zeros((810, 1440, 3), np.uint8))
    monkeypatch.delenv("EXPERIMENT_FOV", raising=False)
    assert experiment.fov_override(images) is None
    monkeypatch.setenv("EXPERIMENT_FOV", "90")
    prior = experiment.fov_override(images)
    assert prior.source == "override"
    assert round(prior.focal, 3) == 720.0
    assert json.loads((tmp_path / "override-lens.json").read_text()) == {"horizontalFovDegrees": 90.0}
