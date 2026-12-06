import json

import numpy as np

from splat_pipeline.align import FINAL_FROM_ARKIT, fit, positions_at, read_arkit_positions, umeyama


def room_walk(count=60, seed=1):
    rng = np.random.default_rng(seed)
    angle = np.linspace(0, 4 * np.pi, count)
    return np.stack([2 * np.cos(angle), 1.5 + 0.2 * np.sin(angle * 3), 1.5 * np.sin(angle)], axis=1) + rng.normal(
        0, 0.002, (count, 3)
    )


def random_rotation(seed=3):
    q, _ = np.linalg.qr(np.random.default_rng(seed).normal(size=(3, 3)))
    return q if np.linalg.det(q) > 0 else -q


def test_umeyama_recovers_scale_rotation_and_translation():
    truth = room_walk()
    rotation, scale, shift = random_rotation(), 0.37, np.array([4.0, -2.0, 1.0])
    colmap = (truth - shift) @ rotation / scale  # an arbitrary frame with arbitrary units
    s, r, t = umeyama(colmap, truth)
    assert np.allclose(s * colmap @ r.T + t, truth, atol=1e-6)


def test_fit_reports_metric_scale_and_ignores_a_few_bad_frames():
    truth = room_walk()
    colmap = (truth - np.array([1.0, 2.0, 3.0])) @ random_rotation() / 0.25
    colmap[[5, 20, 41]] += 3.0  # three frames COLMAP got badly wrong
    alignment = fit(colmap, truth)
    assert alignment is not None
    assert abs(alignment.scale - 0.25) < 0.01
    assert alignment.rmse < 0.01
    assert alignment.inliers == len(truth) - 3


def test_fit_refuses_a_straight_line_and_a_noisy_path():
    line = np.stack([np.linspace(0, 5, 40), np.zeros(40), np.zeros(40)], axis=1)
    assert fit(line, line) is None
    truth = room_walk()
    noisy = truth + np.random.default_rng(9).normal(0, 1.5, truth.shape)
    assert fit(noisy, truth) is None


def test_final_frame_has_gravity_along_plus_y():
    arkit_up = np.array([0.0, 1.0, 0.0])
    assert np.allclose(FINAL_FROM_ARKIT @ arkit_up, [0.0, -1.0, 0.0])
    assert np.isclose(np.linalg.det(FINAL_FROM_ARKIT), 1.0)


def test_reads_arkit_positions_and_skips_untrusted_frames(tmp_path):
    def row(t, x, tracking):
        matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 1.0, 2.0, 1]
        return json.dumps({"i": 0, "t": t, "tracking": tracking, "matrix": matrix})

    file = tmp_path / "poses.jsonl"
    file.write_text(
        "\n".join(
            [json.dumps({"format": "splatstudio-arkit-poses-v1"}), row(0.0, 0.0, "normal"), row(1.0, 2.0, "notAvailable"), row(2.0, 4.0, "normal")]
        )
    )
    times, positions = read_arkit_positions(file)
    assert times.tolist() == [0.0, 2.0]
    assert positions_at(times, positions, np.array([1.0]))[0].tolist() == [2.0, 1.0, 2.0]


def test_skips_truncated_and_malformed_lines(tmp_path):
    good = json.dumps(
        {"t": 0.0, "tracking": "normal", "matrix": [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1.0, 2.0, 3.0, 1]}
    )
    file = tmp_path / "poses.jsonl"
    file.write_text(
        "\n".join(
            [
                good,
                '{"t": 1.0, "tracking": "normal", "matrix": [1, 0, 0',  # truncated mid-write
                json.dumps({"tracking": "normal", "matrix": list(range(16))}),  # no time
                json.dumps({"t": 2.0, "tracking": "normal", "matrix": [1, 2]}),  # matrix too short
                "not json at all",
            ]
        )
    )
    times, positions = read_arkit_positions(file)
    assert times.tolist() == [0.0]
    assert positions.tolist() == [[1.0, 2.0, 3.0]]
