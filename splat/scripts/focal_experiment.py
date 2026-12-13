"""Submit focal-prior experiments to Batch and compare their results.

  AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/focal_experiment.py submit <scan-id>... [--steps 5000] [--fov 106]
  AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/focal_experiment.py report [<scan-id>...]

`submit` runs splat_pipeline.experiment for each scan on the pipeline's queue: one GPU job per scan that
runs COLMAP with and without the prior on the same frames and, unless --steps 0, trains a short splat
for each. `--fov` supplies the lens for scans recorded before the app reported it. Results land in
scans/<id>/experiments/ and nothing about the scan itself changes.

`report` reads the newest result for each scan and prints both arms side by side, then which arm won
on each measure across all scans.
"""

import argparse
import json
import os
import statistics
import subprocess
import sys
from pathlib import Path

import boto3

INFRA = Path(__file__).resolve().parents[1] / "infra"
# Default to the stack's region when the profile does not specify one.
REGION = os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION") or "us-east-1"
PSNR_TIE_DB = 0.2  # smaller held-out PSNR gaps are treated as noise, not a win
RATIO_TIE = 0.01


def output(name: str) -> str:
    return subprocess.check_output(["terraform", "output", "-raw", name], cwd=INFRA, text=True).strip()


def submit(args) -> int:
    bucket, queue, definition = output("bucket"), output("job_queue"), output("job_definition")
    batch = boto3.client("batch", region_name=REGION)
    environment = [{"name": "EXPERIMENT_STEPS", "value": str(args.steps)}]
    if args.fov is not None:
        environment.append({"name": "EXPERIMENT_FOV", "value": str(args.fov)})
    for scan_id in args.scans:
        key = f"scans/{scan_id}/input/scan.mov"
        job = batch.submit_job(
            jobName=f"focal-experiment-{scan_id}"[:128],
            jobQueue=queue,
            jobDefinition=definition,
            parameters={"bucket": bucket, "key": key},
            containerOverrides={
                # Literal values: the command replaces the definition's, so it does not lean on Ref:: substitution.
                "command": ["python", "-m", "splat_pipeline.experiment", "--bucket", bucket, "--key", key],
                "environment": environment,
            },
        )
        print(f"{scan_id}: submitted {job['jobId']}")
    return 0


def latest_reports(s3, bucket: str, scans: list[str]) -> list[dict]:
    newest: dict[str, str] = {}
    prefixes = [f"scans/{scan_id}/experiments/" for scan_id in scans] or ["scans/"]
    for prefix in prefixes:
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
            for item in page.get("Contents", []):
                parts = item["Key"].split("/")
                if len(parts) == 4 and parts[2] == "experiments" and parts[3].startswith("focal-"):
                    newest[parts[1]] = max(newest.get(parts[1], ""), item["Key"])  # names sort by time
    return [json.loads(s3.get_object(Bucket=bucket, Key=key)["Body"].read()) for key in sorted(newest.values())]


def cell(value, digits=2) -> str:
    if value is None:
        return "-"
    return f"{value:.{digits}f}" if isinstance(value, float) else str(value)


def winner(default, prior, higher_is_better: bool, tie: float) -> str | None:
    """'prior', 'default' or 'tie'; None when either arm has no value."""
    if default is None or prior is None:
        return None
    gap = (prior - default) if higher_is_better else (default - prior)
    return "tie" if abs(gap) <= tie else ("prior" if gap > 0 else "default")


MEASURES = (
    # name, field, higher is better, tie threshold
    ("frames lined up", "registered_ratio", True, RATIO_TIE),
    ("ARKit path error (m)", "align_rmse_m", False, 0.005),
    ("held-out PSNR (dB)", "val_psnr", True, PSNR_TIE_DB),
)


def report(args) -> int:
    s3 = boto3.client("s3", region_name=REGION)
    reports = latest_reports(s3, output("bucket"), args.scans)
    if not reports:
        print("No experiment results yet.")
        return 1
    tally: dict[str, list[str]] = {name: [] for name, *_ in MEASURES}
    gaps: dict[str, list[float]] = {name: [] for name, *_ in MEASURES}
    columns = ("arm", "lined up", "ratio", "points", "reproj px", "fov deg", "ARKit m", "PSNR", "note")
    for result in reports:
        print(f"\n{result['scan_id']}  ({result.get('started_at')}, {result.get('selected_frames')} frames, "
              f"{result.get('experiment_steps')} steps)")
        if result.get("error") or result.get("skipped"):
            print(f"  {result.get('error') or result.get('skipped')}")
            continue
        prior = result["prior"]
        print(f"  prior: {prior['fov_deg']} deg ({prior['focal_px']} px) from {prior['source']}")
        rows = [columns]
        arms = {arm["arm"]: arm for arm in result["arms"]}
        for name in ("default", "prior"):
            arm = arms.get(name, {})
            note = arm.get("failed") or arm.get("train_failed") or ("" if arm.get("passes_production_minimum", True) else "below minimum")
            rows.append((
                name,
                f"{cell(arm.get('registered_frames'))}/{cell(arm.get('total_frames'))}",
                cell(arm.get("registered_ratio"), 3),
                cell(arm.get("points_3d")),
                cell(arm.get("mean_reprojection_error_px"), 3),
                cell(arm.get("fov_final_deg")),
                cell(arm.get("align_rmse_m"), 3),
                cell(arm.get("val_psnr")),
                note,
            ))
        widths = [max(len(str(row[index])) for row in rows) for index in range(len(columns))]
        for row in rows:
            print("  " + "  ".join(str(value).ljust(width) for value, width in zip(row, widths)).rstrip())
        default, with_prior = arms.get("default", {}), arms.get("prior", {})
        for name, field, higher, tie in MEASURES:
            # An arm that could not reconstruct at all has lined up nothing.
            a = 0.0 if field == "registered_ratio" and default.get("failed") else default.get(field)
            b = 0.0 if field == "registered_ratio" and with_prior.get("failed") else with_prior.get(field)
            verdict = winner(a, b, higher, tie)
            if verdict:
                tally[name].append(verdict)
                gaps[name].append(b - a)

    print("\nAcross scans (prior minus default):")
    for name, *_ in MEASURES:
        votes = tally[name]
        if not votes:
            print(f"  {name}: no data")
            continue
        print(f"  {name}: prior better {votes.count('prior')}, default better {votes.count('default')}, "
              f"tie {votes.count('tie')}; median change {statistics.median(gaps[name]):+.3f}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("submit", help="start an experiment for each scan")
    run.add_argument("scans", nargs="+")
    run.add_argument("--steps", type=int, default=5000, help="training steps per arm; 0 compares COLMAP only")
    run.add_argument("--fov", type=float, help="lens field of view in degrees, for scans without lens.json")
    show = commands.add_parser("report", help="compare the newest result for each scan")
    show.add_argument("scans", nargs="*")
    args = parser.parse_args()
    return submit(args) if args.command == "submit" else report(args)


if __name__ == "__main__":
    sys.exit(main())
