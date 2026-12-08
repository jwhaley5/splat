# Proposal

## Status

PLANNED (owner, 2026-12-07). Change 3 of the three the owner sequenced in `web-scan-detail`. Nothing is built.

## Why

The owner wants to test more of the backend: upload any video (not only ones recorded in the app), process a scan again with different settings, and compare ARKit-assisted results with plain-video results of the same recording to see how much ARKit really helps. Today the job's settings (`TARGET_FRAMES`, `TOTAL_STEPS`, `FOCAL_PRIOR`, `MIN_REGISTERED_RATIO`) are fixed environment variables, a scan has one result, and only the phone can upload.

## What Changes

- **Runs.** A scan is one recording; each processing attempt is a run with its own settings, status, summary and outputs under `scans/<id>/runs/<runId>/`. The job's first result is run 0 (today's layout, kept where it is).
- **Reprocess with chosen settings** from the scan's page: frames, training steps, focal prior on or off, ARKit poses used or ignored (so one ARKit recording can be processed both ways), and later the floor plan source.
- **Upload any video from the browser**, creating a scan with no poses (a plain-video scan), with the same choice of settings.
- **Compare runs side by side** on the scan's page: frames placed, reprojection error, alignment, held-out PSNR, time and cost, and their previews.
- The existing `splat/scripts/focal_experiment.py` becomes unnecessary for most experiments.

## Capabilities

### New Capabilities
- `scan-runs`: processing a scan more than once with chosen settings, and browser uploads.

## Impact

- Pipeline: settings read from a run's `params.json` instead of only environment variables; outputs under the run's prefix; the trigger starts a run for `runs/<runId>/params.json` as well as for a new video.
- API: start a run, list runs in details (the shape already leaves room for `runs`), browser upload links.
- Web: settings form, runs table and comparison view, video upload.
- Cost: every run is a GPU job; the page shows the estimate before starting.
