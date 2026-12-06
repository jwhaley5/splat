from splat_pipeline.frames import sharpest_per_window


def test_keeps_everything_when_few_frames():
    assert sharpest_per_window([1.0, 2.0, 3.0], 5) == [0, 1, 2]


def test_keeps_the_sharpest_frame_in_each_window():
    scores = [1, 9, 2, 3, 8, 4]
    assert sharpest_per_window(scores, 2) == [1, 4]


def test_returns_exactly_target_frames_in_time_order():
    chosen = sharpest_per_window(list(range(100)), 10)
    assert len(chosen) == 10
    assert chosen == sorted(chosen)
