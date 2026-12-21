"""Level a saved scan's COLMAP model from its cameras and print what the pipeline would do. Changes nothing in S3.

  AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/level_model.py <scan id>

Downloads the scan's saved dataset (work/<id>/dataset.tar), runs align.level_reconstruction on its sparse model
and prints the method, the tilt, the turn as angles about X and Z (to compare with a turn set by hand in a viewer
such as SuperSplat) and the cameras' median pitch after leveling. The /writing/hill-climb post quotes this for
room-test-1.
"""

import argparse
import subprocess
import tarfile
import tempfile
from pathlib import Path

import boto3
import numpy as np
import pycolmap
from splat_pipeline.align import level_reconstruction

INFRA = Path(__file__).resolve().parents[1] / "infra"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("scan")
    args = parser.parse_args()
    bucket = subprocess.check_output(["terraform", "output", "-raw", "bucket"], cwd=INFRA, text=True).strip()
    s3 = boto3.client("s3")
    with tempfile.TemporaryDirectory() as work:
        archive = Path(work) / "dataset.tar"
        for key in (f"work/{args.scan}/dataset.tar", f"scans/{args.scan}/work/dataset.tar"):
            try:
                s3.download_file(bucket, key, str(archive))
                break
            except s3.exceptions.ClientError:
                continue
        else:
            print(f"{args.scan}: no saved dataset")
            return 1
        with tarfile.open(archive) as tar:
            tar.extractall(Path(work) / "dataset", filter="data")
        sparse = next(path.parent for path in (Path(work) / "dataset").rglob("images.bin"))
        model = pycolmap.Reconstruction(str(sparse))
        level = level_reconstruction(model)
        if level is None:
            print(f"{args.scan}: the cameras disagree about which way is down; the pipeline would leave it as it is")
            return 0
        rotations = np.array([image.cam_from_world().rotation.matrix() for image in model.images.values() if image.has_pose])
        pitch = np.degrees(np.arcsin(np.clip(rotations[:, 2, 1], -1, 1)))  # positive: looking down
        r = level.rotation
        print(f"{args.scan}: {len(rotations)} placed frames, method {level.method}, tilt {level.tilt_deg:.1f} deg")
        print(f"  turn about X {np.degrees(np.arctan2(r[2, 1], r[2, 2])):.1f} deg, about Z {np.degrees(np.arctan2(r[1, 0], r[0, 0])):.1f} deg")
        print(f"  image right after leveling: mean |y| {np.abs(rotations[:, 0, 1]).mean():.3f} (0 is level)")
        print(f"  camera pitch after leveling: median {np.median(pitch):.1f} deg down")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
