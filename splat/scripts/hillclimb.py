"""Submit a training-settings hill climb to Batch and read its results.

  AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/hillclimb.py submit <run> <scan id>[,<scan id>...] [--steps 6000] [--budget-minutes 75]
  AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/hillclimb.py report <run> [--log]
  AWS_PROFILE=your-profile uv run --project splat/pipeline python splat/scripts/hillclimb.py export <run> [--out web/src/writing/data/hillclimb-<run>.json]

`submit` runs splat_pipeline.hillclimb as one GPU job. Every scan needs a saved dataset (it has been
through the pipeline once). Submitting an existing run name resumes it from its saved state, which is
also how to continue after the budget ran out; the job refuses a resume whose scans, steps, ceiling or seed differ. Two or three scans of different rooms keep the search
from tuning itself to one room. Nothing about the scans changes; results live under work/hillclimb/<run>/.

`report` prints every trial so far, the best settings so far and, once the job has finished, the
confirmation runs at full length. Apply a winner by setting the printed variables on the job. `--log` adds the
run's timestamped step log.

`export` writes the run's record (search rules, environment, every trial, the log, the confirmation runs) as one JSON
file for a write-up in web/src/writing/. Numbers only: scan ids become "scan A", "scan B", and no frame, render or
splat leaves S3. The confirmation splat stays there until the owner has approved showing it.
"""

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

import boto3
from splat_pipeline.hillclimb import REPEATS, check_ceiling

INFRA = Path(__file__).resolve().parents[1] / "infra"
REGION = os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION") or "us-east-1"
CONFIRM_MINUTES = 40  # room after the search for the two full-length confirmation runs and the downloads
# The budget covers the noise runs (--repeats trials of the starting settings) as well as the search.


def output(name: str) -> str:
    return subprocess.check_output(["terraform", "output", "-raw", name], cwd=INFRA, text=True).strip()


def submit(args) -> int:
    bucket, queue, definition = output("bucket"), output("job_queue"), output("job_definition")
    command = [
        "python", "-m", "splat_pipeline.hillclimb", "--bucket", bucket, "--run", args.run, "--scans", args.scans,
        "--steps", str(args.steps), "--final-steps", str(args.final_steps), "--max-trials", str(args.max_trials),
        "--budget-minutes", str(args.budget_minutes), "--max-gaussians", str(args.max_gaussians),
        "--repeats", str(args.repeats), "--seed", str(args.seed),
    ]
    job = boto3.client("batch", region_name=REGION).submit_job(
        jobName=f"hillclimb-{args.run}"[:128],
        jobQueue=queue,
        jobDefinition=definition,
        parameters={"bucket": bucket, "key": "scans/unset/input/scan.mov"},
        containerOverrides={"command": command},
        timeout={"attemptDurationSeconds": int((args.budget_minutes + CONFIRM_MINUTES) * 60)},
    )
    print(f"{args.run}: submitted {job['jobId']} (searches for {args.budget_minutes:g} min, then confirms)")
    return 0


def load(s3, bucket: str, key: str) -> dict | None:
    try:
        return json.loads(s3.get_object(Bucket=bucket, Key=key)["Body"].read())
    except s3.exceptions.NoSuchKey:
        return None


def report(args) -> int:
    bucket = output("bucket")
    s3 = boto3.client("s3", region_name=REGION)
    prefix = f"work/hillclimb/{args.run}"
    state = load(s3, bucket, f"{prefix}/state.json")
    if state is None:
        print(f"{args.run}: no results yet", file=sys.stderr)
        return 1
    climber = state["climber"]
    print(f"{args.run}: scans {', '.join(state['scans'])}, {state['steps']} steps per trial, {len(climber['trials'])} trials, step size {climber['delta']}")
    noise = state.get("noise")
    if noise:
        print(f"starting settings scored {noise['mean']:.3f} over {len(noise['scores'])} runs (spread {noise['spread']:.3f}); a move must win by {noise['margin']:.3f}")
    print(f"{'#':>3} {'psnr':>7} {'ssim':>7} {'score':>8} {'gauss':>9} {'sec':>5}  change")
    for trial in climber["trials"]:
        if trial["score"] is None:
            print(f"{trial['n']:>3} {'failed':>7} {'':>7} {'':>8} {'':>9} {'':>5}  {trial['label']}  ({trial.get('error')})")
            continue
        mark = "  *" if trial["accepted"] else ""
        print(
            f"{trial['n']:>3} {trial['val_psnr']:>7.2f} {trial['val_ssim']:>7.4f} {trial['score']:>8.3f} "
            f"{trial['gaussians']:>9,} {trial['train_seconds']:>5}  {trial['label']}{mark}"
        )
    if args.log:
        print("\nLog:")
        for event in state.get("events", []):
            print(f"  {event['at']}  {event['kind']:<13} {event['message']}")
    result = load(s3, bucket, f"{prefix}/result.json")
    if result is None:
        print("\nThe job has not finished: no confirmation runs yet.")
        return 0
    print("\nBest settings that differ from the defaults (set as environment variables on the job):")
    for name, value in (result["best_env"] or {}).items():
        print(f"  {name}={value}")
    for name in ("confirm_baseline", "confirm_best"):
        run = result.get(name)
        if run:
            print(
                f"{name}: held-out PSNR {run['val_psnr']} SSIM {run.get('val_ssim')} "
                f"{run['gaussians']:,} Gaussians {run['train_seconds']} s, {run['splat_bytes'] / 1e6:.0f} MB"
            )
    return 0


def export(args) -> int:
    bucket = output("bucket")
    s3 = boto3.client("s3", region_name=REGION)
    prefix = f"work/hillclimb/{args.run}"
    state, result = load(s3, bucket, f"{prefix}/state.json"), load(s3, bucket, f"{prefix}/result.json")
    if state is None or result is None:
        print(f"{args.run}: the job has not finished, so there is nothing to export yet", file=sys.stderr)
        return 1
    text = json.dumps({"state": state, "result": result}, indent=2)
    for number, scan_id in enumerate(state["scans"]):
        text = text.replace(scan_id, f"scan {chr(ord('A') + number)}")
    out = Path(args.out or f"web/src/writing/data/hillclimb-{args.run}.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text + "\n")
    print(f"wrote {out}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    send = commands.add_parser("submit")
    send.add_argument("run")
    send.add_argument("scans", help="Comma-separated scan ids")
    send.add_argument("--steps", type=int, default=6000)
    send.add_argument("--final-steps", type=int, default=15000)
    send.add_argument("--max-trials", type=int, default=60)
    send.add_argument("--budget-minutes", type=float, default=75)
    send.add_argument("--max-gaussians", type=check_ceiling, default=2_000_000, help="0 for no ceiling")
    send.add_argument("--repeats", type=int, default=REPEATS, help="Runs of the starting settings that measure the noise.")
    send.add_argument("--seed", type=int, default=0)
    send.set_defaults(handler=submit)
    show = commands.add_parser("report")
    show.add_argument("run")
    show.add_argument("--log", action="store_true", help="Also print the run's step log.")
    show.set_defaults(handler=report)
    save = commands.add_parser("export")
    save.add_argument("run")
    save.add_argument("--out", help="Default: web/src/writing/data/hillclimb-<run>.json")
    save.set_defaults(handler=export)
    args = parser.parse_args()
    return args.handler(args)


if __name__ == "__main__":
    raise SystemExit(main())
