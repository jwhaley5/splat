"""Training settings. Free of torch so the search and its tests can use it anywhere.

Every setting can be overridden on a job with an environment variable of the same name in capitals
(`GROW_GRAD2D=0.0004`), except three that keep the names the job has always used: `TRAIN_MAX_SIDE`,
`MAX_GAUSSIANS` and `EARLY_STOP`.
"""

import logging
import math
import os
from dataclasses import dataclass, fields

log = logging.getLogger(__name__)

ENV_NAMES = {"max_side": "TRAIN_MAX_SIDE"}
TRUE = {"1", "true", "yes", "on"}
FALSE = {"", "0", "false", "no", "off"}


def env_name(field_name: str) -> str:
    return ENV_NAMES.get(field_name, field_name.upper())


def parse_value(kind: type, raw: str):
    """One environment value as `kind`. Raises ValueError when it cannot be read."""
    text = raw.strip()
    if kind is bool:
        # An empty EARLY_STOP has always meant off (the job compared it with "1").
        if text.lower() in TRUE | FALSE:
            return text.lower() in TRUE
        raise ValueError(f"not a yes/no value: {raw!r}")
    if kind is int:
        number = float(text)  # accepts "500000" and "5e5"
        if not math.isfinite(number) or number != int(number):
            raise ValueError(f"not a whole number: {raw!r}")
        return int(number)
    number = float(text)
    if not math.isfinite(number):
        raise ValueError(f"not a finite number: {raw!r}")
    return number


@dataclass(frozen=True)
class TrainConfig:
    # The cap, size and early stop come from the 2026-12-06 experiments (docs/status-2026-12-06.md): a 500k cap
    # trained 11x faster than uncapped, scored higher on held-out frames and made a file 10x smaller.
    # The densification and learning-rate settings are gsplat's defaults.
    max_side: int = 960  # longest side, in pixels, of the frames trained on
    max_gaussians: int = 500_000  # 0 means no cap
    early_stop: bool = True
    ssim_lambda: float = 0.2  # share of the loss that is structural similarity rather than L1
    grow_grad2d: float = 0.0002  # image-plane gradient above which a Gaussian is split or duplicated
    prune_opa: float = 0.005  # Gaussians fainter than this are removed
    grow_scale3d: float = 0.01  # below this size (relative to the scene) a Gaussian is duplicated, above it split
    # The next three are steps on gsplat's 30,000-step schedule and are scaled to the job's step count.
    # When the cap is reached, growth stops there instead (train.py), so refine_stop only matters uncapped.
    refine_stop: int = 15_000
    # Has no effect in gsplat 1.5.3: its reset test, `step % reset_every == 0 & step > 0`, parses as
    # `step % reset_every == (0 & step) > 0`, which is never true, so opacities are never reset.
    reset_every: int = 3_000
    refine_every: int = 100
    means_lr: float = 1.6e-4  # multiplied by the scene's size
    scales_lr: float = 5e-3
    opacities_lr: float = 5e-2
    sh0_lr: float = 2.5e-3
    init_opacity: float = 0.1
    opacity_reg: float = 0.0  # pushes opacity down, which thins out floaters
    scale_reg: float = 0.0  # pushes sizes down, which stops Gaussians swelling to cover gaps
    absgrad: bool = False  # AbsGS densification; wants a larger grow_grad2d, around 0.0008
    sh_degree: int = 3
    # Seeds torch (the starting rotations) and the order frames are drawn in. None leaves torch unseeded and draws
    # frames with seed 42, as jobs always have. GPU training is not bit-for-bit repeatable even with a seed.
    seed: int | None = None

    @classmethod
    def from_env(cls, **overrides) -> "TrainConfig":
        """Settings from the job's environment. A value that cannot be read is logged and the default kept,
        so a typo in one variable never stops a scan from training."""
        values = {}
        for field in fields(cls):
            raw = os.environ.get(env_name(field.name))
            kind = int if field.name == "seed" else field.type
            if raw is None or (raw.strip() == "" and kind is not bool):
                continue
            try:
                values[field.name] = parse_value(kind, raw)
            except ValueError as error:
                log.warning("Ignoring %s: %s", env_name(field.name), error)
        values.update(overrides)
        return cls(**values)

    def env_overrides(self) -> dict[str, str]:
        """The settings that differ from the defaults, as the environment variables that reproduce them."""
        defaults = TrainConfig()
        result = {}
        for field in fields(self):
            value = getattr(self, field.name)
            if value != getattr(defaults, field.name):
                result[env_name(field.name)] = ("1" if value else "0") if isinstance(value, bool) else str(value)
        return result

    def with_values(self, values: dict) -> "TrainConfig":
        known = {field.name for field in fields(self)}
        return TrainConfig(**{**self.__dict__, **{key: value for key, value in values.items() if key in known}})
