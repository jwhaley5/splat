from splat_pipeline.schedule import reached_cap, should_stop_early


def test_does_not_stop_early_in_training():
    assert not should_stop_early([20.0, 20.01, 20.02], step=1000, total_steps=15000)


def test_needs_three_scores():
    assert not should_stop_early([20.0, 20.05], step=9000, total_steps=15000)


def test_stops_when_the_score_stalls():
    assert should_stop_early([24.5, 24.52, 24.55], step=9000, total_steps=15000)


def test_keeps_going_while_the_score_improves():
    assert not should_stop_early([23.0, 23.5, 24.0], step=9000, total_steps=15000)


def test_cap_is_off_at_zero():
    assert not reached_cap(10_000_000, 0)
    assert reached_cap(600_000, 600_000)
    assert not reached_cap(599_999, 600_000)
