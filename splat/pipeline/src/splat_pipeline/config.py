"""Training settings. Free of torch so the search and its tests can use it anywhere.

Every setting can be overridden on a job with an environment variable of the same name in capitals
(`GROW_GRAD2D=0.0004`), except three that keep the names the job has always used: `TRAIN_MAX_SIDE`,
`MAX_GAUSSIANS` and `EARLY_STOP`.
"""

import os
from dataclasses import dataclass, fields

ENV_NAMES = {"max_side": "TRAIN_MAX_SIDE"}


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
    refine_stop: int = 15_000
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
    seed: int = 42

    @classmethod
    def from_env(cls, **overrides) -> "TrainConfig":
        values = {}
        for field in fields(cls):
            raw = os.environ.get(ENV_NAMES.get(field.name, field.name.upper()))
            if raw is None or raw == "":
                continue
            values[field.name] = raw == "1" if field.type is bool else field.type(raw)
        values.update(overrides)
        return cls(**values)

    def with_values(self, values: dict) -> "TrainConfig":
        known = {field.name for field in fields(self)}
        return TrainConfig(**{**self.__dict__, **{key: value for key, value in values.items() if key in known}})
