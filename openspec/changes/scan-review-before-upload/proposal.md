# Proposal

## Status

PLANNED (owner, 2026-12-08). The review step is decided: two scans were uploaded and queued for GPU processing by mistake, and the owner wants a scan to stay on the phone until they choose to send it. The time estimate is the owner's second idea, "something else to think about", and is proposed in `design.md`, not decided. Nothing is built.

## Why

Today a scan uploads as soon as recording finishes, and the video landing in S3 starts the GPU job (`splat/infra/trigger.tf`). Nobody sees the scan first, and a bad or accidental recording spends GPU time before it can be stopped. Two scans did on 2026-12-08. The owner also wants to know, before sending, roughly how long rendering will take and, if it is sensible, what it will cost.

## What Changes

- A finished recording is held on the phone as **Ready to send**. Nothing is uploaded and no cloud record is made until the owner taps Send.
- Review becomes the decision screen: it shows what will be sent (duration, size, whether ARKit poses exist, whether a RoomPlan room exists) with **Send to cloud** and **Discard**. The scans list marks held scans and counts them.
- Send uploads the input, then asks the service to start the job. An upload alone never starts GPU work: a new authenticated `POST /scans/{id}/process` is the only thing that submits a Batch job. The video's S3 event stops starting jobs.
- The owner can cancel a queued or running job and, separately, delete the uploaded scan (all objects under `scans/<id>/`, the cached dataset and the table row). Both are owner-only.
- Every job records per-stage timings and the inputs that likely affect them (duration, resolution, fps, frames used, ARKit or not, iterations, instance type, image version). Review shows a range such as "usually 8-35 min, plus about 5 min to start", never a promise. Cost is shown only when `scan-cost-tracking` has measured it.
- Existing scans keep their meaning: completed scans that already uploaded stay as they are, scans that never uploaded become Ready to send, and scans mid-upload show Retry rather than a new review.
- Later, an off-by-default setting may send new scans automatically.

## Capabilities

### New Capabilities
- `scan-review-before-upload`: holding a finished scan, reviewing what will be sent, sending or discarding, the explicit process call, cancelling or deleting a sent scan, and estimating render time.

### Modified Capabilities
- `scan-upload`: its "upload automatically" and "video upload triggers processing" requirements are replaced by the review and explicit process rules here.
- `scan-cloud-status`: adds the uploaded-but-not-started and cancelled states, and the estimate.

## Relation to other changes

- `scan-runs` (PLANNED): its "start a run" is the same explicit process call with settings, and its browser upload is "upload, then process". If `scan-runs` lands first, its S3-triggered runs are replaced by this route; if this lands first, `scan-runs` extends the route instead of adding a second trigger. Its comparison view can use the same timings and estimate.
- `scan-cost-tracking` (PLANNED): this change records the timings and inputs an estimate needs; it does not model cost. Cost appears here only from that change's per-job cost.
- `scan-cloud-status`: the stage timeline stays; the estimate is shown before a job exists.

## Impact

- App: `ScanStore` (a local `send_state`, migration), `useScanRecorder` (stop auto-upload), `uploadScan` split into upload and process, `ScanReview`, `ScanCard`/`ScansList`, `format`, and the Camera module (file sizes, delete a recording).
- API: `handler.py` routes for process, cancel, delete and the time estimate; status precedence; tests.
- Infra (Terraform): API routes for process, cancel, delete and estimate (and DELETE in CORS), Lambda permissions to submit and cancel Batch jobs and delete objects; the S3 event rule retired after the app update.
- Pipeline: `summary.json` inputs and stage timings; a cancel marker check; no estimate work in the job.
- The deltas for `openspec/specs/scan-upload` and `scan-cloud-status` are written when this change is applied; this change's spec file covers the new capability.
