# Proposal

## Why

Three pieces of work were merged quickly so that sign-in (`user-accounts-and-scan-library`) could go first: an in-app splat viewer, room-size measurement in the cloud job, and an ultra-wide lens choice with stabilization off for Camera-source scans. They build and type-check, and some have unit tests or a headless render, but **none has been run on a phone or in the cloud**, and none has had a code review. This change records what each is meant to do, so it can be tested and reviewed later, and keeps the gaps visible instead of implied.

## Status

All code in this change is **implemented and UNTESTED end to end, and UNREVIEWED**. See `tasks.md` for what was and was not checked.

## What Changes

- **In-app splat viewer**: a native Metal renderer in the `SplatView` module, a Viewer screen, a download cache, and "View splat" opening it instead of the browser.
- **Room size**: the job measures the trained splat and writes width, depth and height into its summary and status; the app shows it.
- **Lens choice**: a 1x / 0.5x switch for the plain camera (photos and Camera-source scans) and video stabilization turned off for recordings.
- The dataset cache remembers whether a scan was aligned, so a reused dataset keeps its metric scale.

## Capabilities

### New Capabilities
- `splat-viewer`: viewing a finished or draft splat inside the app.
- `room-dimensions`: the size of the scanned space reported by the job.

### Modified Capabilities
- `scan-capture`: lens choice for the plain camera and stabilization off.

## Impact

- App: `SplatView` native module, Viewer screen and route, review screen, capture screen, `Camera` native module.
- Pipeline: `dimensions.py`, `train.py`, `colmap.py`, `run_job.py`.
- Out of scope: ultra-wide for ARKit scans (ARKit cannot select it), spherical-harmonic colour, a smaller phone-sized splat file, Android.
