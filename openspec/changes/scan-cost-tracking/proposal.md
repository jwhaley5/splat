# Proposal

## Why

The Review screen shows an estimated GPU cost (2026-12-07): the job's running time plus about 4 minutes of boot and idle time, at the range of current Spot prices for the four instance types the queue may use ($0.66 to $1.06 an hour). It is a range because the job does not record which instance it ran on or what that instance cost. The owner wants the actual cost of each scan, and of its expensive stages: working out camera positions (COLMAP, about 80% of the run) and training. That is the number to watch when deciding whether to upload a scan, and to measure speed-ups against.

## Status

PLANNED. Nothing is built. The estimate in `SplatStudio/src/features/Scans/timeline.ts` (`estimateGpuCost`) stays until measured costs replace it.

## What Changes

- The job records which instance it ran on (instance id, type, Availability Zone, Spot or On-Demand) from the instance metadata service, and the hourly price for that instance at that time.
- The job writes the cost of each stage (download, frames, COLMAP, training, saving) and the total, including the instance's boot and image download before the job began, into `summary.json`, `status.json` and the scan table.
- Later, the recorded costs are checked against AWS's own billing data, joined on the instance id, so the figure in the app can be trusted.
- The app shows the measured cost per scan and per stage, and keeps the estimate only for scans processed before this change.

## Capabilities

### New Capabilities
- `scan-cost`: what processing a scan cost, overall and per stage.

### Modified Capabilities
- None. `scan-cloud-status` gains fields; its behaviour is unchanged.

## Impact

- Pipeline: `run_job.py`, `status.py`, a new `cost.py`.
- Infra (Terraform): `ec2:DescribeSpotPriceHistory` for the job role; later a billing data export to S3.
- API: pass the cost fields through (`handler.py`).
- App: `StageTimeline.tsx`, `timeline.ts`, scan types.
