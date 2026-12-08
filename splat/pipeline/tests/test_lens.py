import json
import math

import cv2
import numpy as np

from splat_pipeline.lens import FocalPrior, choose_prior, from_lens_file, from_poses


def write_poses(path, width, height, focals):
    header = {"format": "splatstudio-arkit-poses-v1", "video": "a.mov", "width": width, "height": height}
    lines = [json.dumps(header)] + [json.dumps({"i": index, "t": index / 30, "fx": fx}) for index, fx in enumerate(focals)]
    path.write_text("\n".join(lines) + "\n")


def test_lens_file_gives_the_focal_across_the_long_side(tmp_path):
    lens = tmp_path / "lens.json"
    lens.write_text(json.dumps({"horizontalFovDegrees": 90.0}))
    prior = from_lens_file(lens, 1440, 810)
    assert prior.source == "lens"
    assert math.isclose(prior.focal, 720.0)
    assert math.isclose(prior.fov_degrees, 90.0)


def test_lens_file_ignores_the_frame_orientation(tmp_path):
    lens = tmp_path / "lens.json"
    lens.write_text(json.dumps({"horizontalFovDegrees": 106.0}))
    assert math.isclose(from_lens_file(lens, 1440, 810).focal, from_lens_file(lens, 810, 1440).focal)


def test_lens_file_rejects_missing_or_unreal_values(tmp_path):
    lens = tmp_path / "lens.json"
    for body in ("not json", "{}", json.dumps({"horizontalFovDegrees": 0}), json.dumps({"horizontalFovDegrees": 179})):
        lens.write_text(body)
        assert from_lens_file(lens, 1440, 810) is None
    assert from_lens_file(tmp_path / "missing.json", 1440, 810) is None


def test_poses_give_the_median_focal_scaled_to_the_frames(tmp_path):
    poses = tmp_path / "poses.jsonl"
    write_poses(poses, 1920, 1440, [1500.0, 1510.0, 9999.0])
    prior = from_poses(poses, 1440, 1080)
    assert prior.source == "arkit"
    assert math.isclose(prior.focal, 1510.0 * 1440 / 1920)


def test_poses_skip_bad_lines_and_need_a_header(tmp_path):
    poses = tmp_path / "poses.jsonl"
    write_poses(poses, 1920, 1440, [1500.0])
    poses.write_text(poses.read_text() + '{"i": 9, "fx": \n[]\n{"fx": -1}\n')
    assert math.isclose(from_poses(poses, 1920, 1440).focal, 1500.0)
    poses.write_text(json.dumps({"fx": 1500.0}) + "\n")
    assert from_poses(poses, 1920, 1440) is None


def test_colmap_params_put_the_principal_point_in_the_centre():
    assert FocalPrior(700.0, 1440, 810, "lens").colmap_params() == "700.000,720.000,405.000,0"


def test_choose_prefers_the_lens_file_and_falls_back_to_poses(tmp_path):
    images = tmp_path / "images"
    images.mkdir()
    cv2.imwrite(str(images / "frame_000001.jpg"), np.zeros((810, 1440, 3), np.uint8))
    lens = tmp_path / "lens.json"
    lens.write_text(json.dumps({"horizontalFovDegrees": 90.0}))
    poses = tmp_path / "poses.jsonl"
    write_poses(poses, 1440, 810, [1100.0])
    assert choose_prior(images, lens, poses).source == "lens"
    assert choose_prior(images, None, poses).source == "arkit"
    assert choose_prior(images, None, None) is None
    assert choose_prior(tmp_path / "empty", lens, poses) is None
