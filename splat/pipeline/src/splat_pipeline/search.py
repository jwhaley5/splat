"""Hill climbing over training settings. Free of torch and AWS so it can be tested anywhere.

A pass tries every knob one step up and one step down from the best settings so far, in random order,
and moves to a neighbour as soon as it scores better than the best by more than `margin`. When a full
pass finds nothing, the step size halves; the search ends when it falls below `min_delta`.

Numeric knobs move in a normalised coordinate (log or linear between low and high), so one `delta`
means a comparable change for a learning rate and for a Gaussian count.
"""

import json
import math
import random
from dataclasses import dataclass
from typing import Any

Config = dict[str, Any]


@dataclass(frozen=True)
class Knob:
    name: str
    default: Any
    low: float = 0.0
    high: float = 1.0
    scale: str = "linear"  # "linear", "log" or "bool"
    integer: bool = False

    def to_unit(self, value: float) -> float:
        if self.scale == "log":
            return (math.log(value) - math.log(self.low)) / (math.log(self.high) - math.log(self.low))
        return (value - self.low) / (self.high - self.low)

    def from_unit(self, unit: float) -> float:
        unit = min(1.0, max(0.0, unit))
        if self.scale == "log":
            value = math.exp(math.log(self.low) + unit * (math.log(self.high) - math.log(self.low)))
        else:
            value = self.low + unit * (self.high - self.low)
        if self.integer:
            return int(round(value))
        return float(f"{value:.4g}")  # short values keep the state file and the report readable

    def move(self, value: Any, direction: int, delta: float) -> Any:
        """The value one step in `direction` (-1 or +1), or the same value when it cannot move."""
        if self.scale == "bool":
            return not value
        if value <= 0 and self.scale == "log":
            return value
        return self.from_unit(self.to_unit(value) + direction * delta)


# Training settings worth searching. Defaults match TrainConfig, so the first trial is today's behaviour.
# Bounds are wide enough to find a different regime, tight enough to stay clear of settings that diverge.
KNOBS = (
    Knob("max_gaussians", 500_000, 200_000, 4_000_000, "log", integer=True),
    Knob("max_side", 960, 640, 1440, "linear", integer=True),
    Knob("ssim_lambda", 0.2, 0.0, 0.5),
    Knob("grow_grad2d", 0.0002, 0.00005, 0.001, "log"),
    Knob("prune_opa", 0.005, 0.001, 0.02, "log"),
    Knob("grow_scale3d", 0.01, 0.003, 0.05, "log"),
    Knob("refine_stop", 15_000, 5_000, 25_000, "linear", integer=True),
    Knob("reset_every", 3_000, 1_500, 10_000, "log", integer=True),
    Knob("means_lr", 1.6e-4, 4e-5, 6.4e-4, "log"),
    Knob("scales_lr", 5e-3, 1.25e-3, 2e-2, "log"),
    Knob("opacities_lr", 5e-2, 1.25e-2, 2e-1, "log"),
    Knob("sh0_lr", 2.5e-3, 6e-4, 1e-2, "log"),
    Knob("init_opacity", 0.1, 0.03, 0.5, "log"),
    Knob("opacity_reg", 0.0, 0.0, 0.02),
    Knob("scale_reg", 0.0, 0.0, 0.02),
    Knob("absgrad", False, scale="bool"),
)
KNOBS_BY_NAME = {knob.name: knob for knob in KNOBS}


def default_config() -> Config:
    return {knob.name: knob.default for knob in KNOBS}


def config_key(config: Config) -> str:
    return json.dumps(config, sort_keys=True)


def objective(psnr: float | None, ssim: float | None, ssim_weight: float = 10.0) -> float:
    """One number to climb: held-out PSNR plus SSIM scaled to a comparable range.

    PSNR alone rewards smooth, blurry fits; SSIM drops when detail is lost, so together they push
    toward sharpness. A run with no held-out views has nothing to rank and scores -inf.
    """
    if psnr is None or ssim is None:
        return float("-inf")
    return psnr + ssim_weight * ssim


class HillClimber:
    def __init__(
        self,
        knobs: tuple[Knob, ...] = KNOBS,
        *,
        seed: int = 0,
        delta: float = 0.25,
        min_delta: float = 0.05,
        margin: float = 0.05,
        state: dict | None = None,
    ):
        self.knobs = {knob.name: knob for knob in knobs}
        self.margin = margin
        self.min_delta = min_delta
        self.rng = random.Random(seed)
        saved = state or {}
        self.delta: float = saved.get("delta", delta)
        self.best: Config | None = saved.get("best")
        best_score = saved.get("best_score")
        self.best_score: float = float("-inf") if best_score is None else best_score
        self.pending: list[list] = saved.get("pending", [])  # moves left in this pass: [knob, direction]
        self.improved_in_pass: bool = saved.get("improved_in_pass", False)
        self.passes: int = saved.get("passes", 0)
        self.trials: list[dict] = saved.get("trials", [])
        # A failed trial is stored with no score; remember it as the worst so it is not tried again.
        self.scores: dict[str, float] = {
            config_key(trial["config"]): float("-inf") if trial["score"] is None else trial["score"]
            for trial in self.trials
        }

    @property
    def finished(self) -> bool:
        return self.best is not None and not self.pending and self.delta < self.min_delta

    def _new_pass(self) -> None:
        moves = [[name, direction] for name, knob in self.knobs.items() for direction in ((1,) if knob.scale == "bool" else (-1, 1))]
        self.rng.shuffle(moves)
        self.pending = moves
        self.improved_in_pass = False
        self.passes += 1

    def next_trial(self) -> tuple[Config, str] | None:
        """The next settings to try and a short label for them, or None when the search is over.

        The first trial is the starting settings. Moves that land on settings already tried are skipped.
        """
        if self.best is None:
            return default_config(), "start"
        while not self.finished:
            if not self.pending:
                if not self.improved_in_pass and self.passes > 0:
                    self.delta /= 2
                    if self.delta < self.min_delta:
                        return None
                self._new_pass()
            name, direction = self.pending.pop(0)
            knob = self.knobs[name]
            candidate = dict(self.best)
            candidate[name] = knob.move(self.best[name], direction, self.delta)
            if candidate[name] == self.best[name] or config_key(candidate) in self.scores:
                continue
            return candidate, f"{name} {self.best[name]} -> {candidate[name]}"
        return None

    def record(self, config: Config, label: str, score: float | None, detail: dict | None = None) -> bool:
        """Store a finished trial; `score` is None when it failed. True when it became the new best."""
        self.scores[config_key(config)] = float("-inf") if score is None else score
        won = score is not None and (self.best is None or score > self.best_score + self.margin)
        self.trials.append(
            {"n": len(self.trials), "label": label, "config": config, "score": score, "accepted": won, **(detail or {})}
        )
        if won:
            self.best, self.best_score = dict(config), score
            self.improved_in_pass = True
        return won

    def state(self) -> dict:
        return {
            "delta": self.delta,
            "best": self.best,
            "best_score": None if self.best is None else self.best_score,
            "pending": self.pending,
            "improved_in_pass": self.improved_in_pass,
            "passes": self.passes,
            "trials": self.trials,
        }
