# Proposal

## Why

The web library (change `web-scan-library`) lists scans but stops at the card. Everything the pipeline learns about a scan already sits in S3: `summary.json` records how many frames were picked and placed, the COLMAP points and reprojection error, the focal length it started from and ended at, how closely it lined up with ARKit, the room size, the training curve with held-out PSNR, and the timings; `status.json` records each stage's start and end. None of it is visible without an agent reading S3. The owner wants to open a scan in the browser, see all of it, and download the recording, the ARKit poses and the splat.

This is the first of three changes the owner sequenced on 2026-12-07:

1. This change: the scan detail page, read-only, with downloads.
2. Attach files to a scan and upload revised splats (for example one with part of the room cropped out), kept as revisions with a note, the original kept, one marked current.
3. Upload any video from the browser and process a scan again with chosen settings, each attempt a "run" under the scan (`scans/<id>/runs/<runId>/`), so ARKit and plain-video results of the same recording can be compared side by side.

## What Changes

- A new API route `GET /scans/{id}/details` returns, for a scan the user owns, its row (name, dates, length), its status with the stage timeline, its `summary.json`, and the files it has (recording, poses, lens report, splat, preview), each with its size and a one-hour download link that saves under a readable file name.
- The web library's cards open a detail page at `/scans/<id>`. The page shows the preview, the state and stage timeline, quality (frames placed, reprojection error, ARKit alignment error, held-out PSNR, Gaussian count), camera (focal prior source and value, final focal length and field of view), room size, training (steps run, early stop, curve of PSNR and loss), processing settings, and a download list. A ready scan also offers **Open in SuperSplat**, which loads the splat in the SuperSplat editor from its signed link. Back returns to the library.
- The response is shaped so that change 3 can add a `runs` list and change 2 a `revisions` list without changing what this change returns.

## Capabilities

### New Capabilities
- `web-scan-detail`: one scan's details and downloads on the web.

### Modified Capabilities
- None. `GET /scans` and `GET /scans/{id}`, which the phone uses, are unchanged.

## Impact

- `splat/api/handler.py` and its tests, `splat/infra/api.tf` (one new route), `web/src` (routing, detail page, API client).
- One Terraform apply: one route added to the HTTP API and a new Lambda version. Nothing else changes.
- Out of scope: viewing the splat in 3D in the page (a ready splat opens in the SuperSplat editor through a link instead), uploads, re-running, cost (change `scan-cost-tracking` adds measured cost; this page shows it once the status carries it).
