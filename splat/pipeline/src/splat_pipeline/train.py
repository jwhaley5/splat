import os
import subprocess
from pathlib import Path

from .frames import PipelineError

BRUSH = os.environ.get("BRUSH_BIN", "brush_app")


def train(dataset: Path, output: Path, steps: int, log: Path) -> dict:
    """Train a Gaussian splat with Brush. The dataset holds images/ and sparse/0/."""
    output.mkdir(parents=True)
    with log.open("w") as handle:
        result = subprocess.run(
            [
                BRUSH, str(dataset), "--total-steps", str(steps),
                "--export-path", str(output), "--export-name", "scene.ply",
                "--eval-split-every", "8", "--eval-every", str(steps),
            ],
            stdout=handle,
            stderr=subprocess.STDOUT,
        )
    if result.returncode != 0 or not (output / "scene.ply").exists():
        tail = log.read_text()[-800:]
        raise PipelineError(f"Training failed. {tail}")
    return {"train_steps": steps, "splat_bytes": (output / "scene.ply").stat().st_size}
