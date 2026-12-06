import numpy as np

from splat_pipeline.dataset import scene_scale, split_holdout


def test_holdout_keeps_every_eighth_view_for_evaluation():
    items = list(range(40))
    train, val = split_holdout(items, 8)
    assert val == [0, 8, 16, 24, 32]
    assert len(train) == 35
    assert set(train).isdisjoint(val)


def test_a_tiny_scene_trains_on_everything():
    train, val = split_holdout(list(range(10)), 8)
    assert len(train) == 10
    assert val == []


def test_scene_scale_is_the_camera_spread_with_margin():
    poses = []
    for x in (-1.0, 1.0):
        pose = np.eye(4)
        pose[0, 3] = x
        poses.append(pose)
    assert abs(scene_scale(poses) - 1.1) < 1e-6
