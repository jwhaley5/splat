import logging

import pytest

from splat_pipeline.config import TrainConfig, env_name, parse_value


def test_defaults_are_the_settings_jobs_trained_with_before_the_search():
    # master's train.py constants and DefaultStrategy arguments before TrainConfig existed (2026-12-20).
    config = TrainConfig()
    assert (config.max_side, config.max_gaussians, config.early_stop, config.ssim_lambda) == (960, 500_000, True, 0.2)
    assert (config.refine_stop, config.reset_every, config.refine_every) == (15_000, 3_000, 100)
    # gsplat 1.5.3 DefaultStrategy defaults, which master left in place.
    assert (config.grow_grad2d, config.prune_opa, config.grow_scale3d, config.absgrad) == (0.0002, 0.005, 0.01, False)
    assert (config.means_lr, config.scales_lr, config.opacities_lr, config.sh0_lr) == (1.6e-4, 5e-3, 5e-2, 2.5e-3)
    assert (config.init_opacity, config.opacity_reg, config.scale_reg, config.sh_degree) == (0.1, 0.0, 0.0, 3)
    assert config.seed is None  # master never seeded torch


def test_an_empty_environment_gives_the_defaults(monkeypatch):
    for name in TrainConfig.__dataclass_fields__:
        monkeypatch.delenv(env_name(name), raising=False)
    assert TrainConfig.from_env() == TrainConfig()


def test_empty_early_stop_means_off_as_it_always_has(monkeypatch):
    monkeypatch.setenv("EARLY_STOP", "")
    assert TrainConfig.from_env().early_stop is False


@pytest.mark.parametrize("raw, expected", [("1", True), ("true", True), ("YES", True), ("0", False), ("off", False), ("", False)])
def test_yes_no_values(raw, expected):
    assert parse_value(bool, raw) is expected


def test_whole_numbers_accept_scientific_notation():
    assert parse_value(int, "5e5") == 500_000
    assert parse_value(int, " 1280 ") == 1280
    with pytest.raises(ValueError):
        parse_value(int, "1.5")
    with pytest.raises(ValueError):
        parse_value(float, "nan")


def test_an_unreadable_value_is_logged_and_the_default_kept(monkeypatch, caplog):
    monkeypatch.setenv("MAX_GAUSSIANS", "lots")
    monkeypatch.setenv("TRAIN_MAX_SIDE", "1280")
    monkeypatch.setenv("ABSGRAD", "maybe")
    with caplog.at_level(logging.WARNING):
        config = TrainConfig.from_env()
    assert (config.max_gaussians, config.max_side, config.absgrad) == (500_000, 1280, False)
    assert "MAX_GAUSSIANS" in caplog.text and "ABSGRAD" in caplog.text


def test_empty_numbers_are_ignored(monkeypatch):
    monkeypatch.setenv("MAX_GAUSSIANS", "")
    assert TrainConfig.from_env().max_gaussians == 500_000


def test_seed_reads_from_the_environment(monkeypatch):
    monkeypatch.setenv("SEED", "7")
    assert TrainConfig.from_env().seed == 7


def test_env_overrides_round_trip_through_from_env(monkeypatch):
    for name in TrainConfig.__dataclass_fields__:
        monkeypatch.delenv(env_name(name), raising=False)
    tuned = TrainConfig().with_values({
        "max_side": 1280, "max_gaussians": 1_200_000, "grow_grad2d": 0.000115, "absgrad": True, "early_stop": False, "seed": 3,
    })
    overrides = tuned.env_overrides()
    assert overrides["TRAIN_MAX_SIDE"] == "1280" and overrides["ABSGRAD"] == "1" and overrides["EARLY_STOP"] == "0"
    assert "SSIM_LAMBDA" not in overrides  # unchanged settings are left out
    for name, value in overrides.items():
        monkeypatch.setenv(name, value)
    assert TrainConfig.from_env() == tuned
