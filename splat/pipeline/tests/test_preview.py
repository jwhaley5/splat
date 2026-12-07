import numpy as np
import pytest

from splat_pipeline.preview import (
    candidate_views,
    median_depth,
    pick_view,
    choose_view,
    render_preview,
    resized,
    scaled_intrinsics,
    upright_turns,
    write_jpeg,
)


def test_choose_view_is_the_middle_of_the_recording():
    assert choose_view(0) is None
    assert choose_view(1) == 0
    assert choose_view(30) == 15


def test_scaled_intrinsics_keep_the_field_of_view():
    K = np.array([[500.0, 0, 480], [0, 500.0, 270], [0, 0, 1]])
    scaled, width, height = scaled_intrinsics(K, 960, 540, 1080)
    assert (width, height) == (1080, 608)
    assert scaled[0, 0] / width == pytest.approx(K[0, 0] / 960)
    assert scaled[1, 2] == pytest.approx(K[1, 2] * 1080 / 960)
    assert scaled[2, 2] == 1


def test_thumbnail_keeps_aspect_and_writes_a_jpeg(tmp_path):
    image = np.zeros((608, 1080, 3), dtype=np.uint8)
    image[:, :540] = (255, 0, 0)
    thumb = resized(image, 320)
    assert thumb.shape == (180, 320, 3)
    write_jpeg(thumb, tmp_path / "thumb.jpg")
    assert (tmp_path / "thumb.jpg").read_bytes()[:2] == b"\xff\xd8"


def test_a_failing_render_never_raises(tmp_path):
    def broken(*_args):
        raise RuntimeError("GPU fell over")

    view = {"K": None, "camtoworld": None, "width": 10, "height": 10}
    assert render_preview(broken, {}, [view], tmp_path, 3) is False
    assert not (tmp_path / "thumb.jpg").exists()


def test_no_views_means_no_preview(tmp_path):
    assert render_preview(lambda *_: None, {}, [], tmp_path, 3) is False


def test_candidates_come_from_the_middle_half_of_the_recording():
    assert candidate_views(0) == []
    assert candidate_views(1) == [0]
    picks = candidate_views(30)
    assert len(picks) <= 7 and min(picks) >= 7 and max(picks) < 22


UP = np.array([0.0, -1.0, 0.0])  # the ARKit-aligned convention


def camera(right, down):
    pose = np.eye(4)
    pose[:3, 0], pose[:3, 1] = right, down
    pose[:3, 2] = np.cross(right, down)
    return pose


def test_upright_turns_for_each_way_the_phone_was_held():
    assert upright_turns(camera([1, 0, 0], [0, 1, 0]), UP) == 0  # held as the picture is drawn
    assert upright_turns(camera([-1, 0, 0], [0, -1, 0]), UP) == 2  # upside down
    assert upright_turns(camera([0, -1, 0], [1, 0, 0]), UP) == 1  # world up is to the picture's right
    assert upright_turns(camera([0, 1, 0], [-1, 0, 0]), UP) == 3  # world up is to the picture's left


def test_rot90_by_upright_turns_moves_the_up_side_to_the_top():
    image = np.zeros((4, 6), dtype=np.uint8)
    image[:, -1] = 255  # the right edge is "up"
    turned = np.rot90(image, upright_turns(camera([0, -1, 0], [1, 0, 0]), UP))
    assert turned.shape == (6, 4) and turned[0].min() == 255


def test_median_depth_counts_only_points_in_view():
    K = np.array([[100.0, 0, 50], [0, 100.0, 50], [0, 0, 1]])
    points = np.array([[0, 0, 2.0], [0, 0, 4.0], [0, 0, 6.0], [0, 0, -5.0], [100, 0, 3.0]])
    assert median_depth(points, np.eye(4), K, 100, 100) == 4.0  # behind and off-screen points are ignored
    assert median_depth(np.array([[0, 0, -1.0]]), np.eye(4), K, 100, 100) == 0.0


def test_pick_view_prefers_the_widest_of_the_cleaner_half():
    scores = [-0.01, -0.02, -0.05, -0.04]  # closer to zero matches the real frame better
    depths = [1.0, 3.0, 9.0, 2.0]  # view 2 is widest but full of floaters
    assert pick_view(scores, depths) == 1
