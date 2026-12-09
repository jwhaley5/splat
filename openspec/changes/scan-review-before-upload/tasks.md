# Tasks

PLANNED (2026-12-08). Answer the open questions in `design.md` first, in particular the Discard confirmation, the storage warning and the estimate wording.

## 1. Hold and review

- [ ] 1.1 Database migration: add `scans.send_state` with `held`, `sending` and `sent`; start new scans as `held`, default existing rows to `sent`, set `sending` for scans whose upload was interrupted, and set `held` for completed scans that never uploaded. Verify with app database tests on a fresh and an upgraded database.
- [ ] 1.2 Stop auto-upload: `useScanRecorder` saves the recording and opens Review without calling the upload; `applyRecordingEvent` records `complete` and `held` together. Verify with tests that two finished recordings make no upload request.
- [ ] 1.3 Camera module: add a native call for the video, poses, room and lens sizes, and one to delete a recording's files. Verify path validation with unit tests, then on the phone.
- [ ] 1.4 Review: show duration, total size, ARKit poses yes/no and floor-plan room yes/no; add Send to cloud and Discard (with confirmation), the missing-file state, and the Start processing state after an upload whose process call failed. Verify with app tests, typecheck, and a device scan.
- [ ] 1.5 List: show a "Ready to send" chip and count, keep held scans out of status polling, and never adopt a cloud state for a held scan. Verify with tests on `scanBadge`, `ScansList` and `mergeLibrary`.

## 2. The server starts work only on request

- [ ] 2.1 API: add `POST /scans/{id}/process` with the owner check, a video `HEAD`, a conditional claim, `SubmitJob`, the stored job id, 409 for missing input, and an idempotent repeat. Verify with API tests, including two concurrent calls and a failed submit that releases the claim.
- [ ] 2.2 Status: report `uploaded` for a video with no job, `queued` for a claimed job, and `cancelled` for a cancelled job; add both states to the app types and labels. Verify with API tests and app typecheck.
- [ ] 2.3 Infra: add the process route and the Lambda permission to submit Batch jobs; for the transition, retarget the S3 event to a dispatcher that submits only when `processRequested` is set. Verify with `terraform plan` showing only these changes.
- [ ] 2.4 App: request links with `defer: true`, upload poses, room and video, then call process; retry process without re-uploading; remove `startUpload`. Verify with app tests and one real scan.
- [ ] 2.5 Rollout: install the app build, confirm an upload alone starts nothing and Send starts one job, then disable the S3 rule and remove it, its role and its dead-letter queue. Verify old queued scans and the new flow before removing the rule.

## 3. Cancel and delete

- [ ] 3.1 API: add `POST /scans/{id}/cancel` with the cancel marker, `CancelJob`, the row update and the already-finished case. Verify with API tests for a queued job, a running job and a finished one.
- [ ] 3.2 Pipeline: check the cancel marker before each stage and never overwrite a cancelled status. Verify with unit tests on the marker and one cancelled real job.
- [ ] 3.3 API: add `DELETE /scans/{id}` that refuses an active job, then deletes `scans/<id>/`, `work/<id>/` and the row. Verify with API tests, including another owner's id and a run with extra prefixes.
- [ ] 3.4 Infra: allow the API Lambda to cancel jobs and delete objects, add the DELETE route and CORS method, and raise the timeout if deleting a large scan needs it. Verify with `terraform plan`.
- [ ] 3.5 App: add Cancel and Delete to Review, with confirmation and local cleanup after a successful delete. Verify on the phone with a cancelled scan and a finished one.

## 4. Time estimate

- [ ] 4.1 Pipeline: write `timings_seconds` (download, frames, poses/COLMAP, training, export, total) and `inputs` (duration, resolution, fps, candidate and selected frames, ARKit or not, focal prior, steps, floor plan, reused dataset) to `summary.json`; write instance type and image version with them. Verify with a unit test on a sample summary and one real job.
- [ ] 4.2 API and row: record queue seconds and the fields the estimator reads on the scan row. Verify with tests on a submitted and a finished job.
- [ ] 4.3 API: `GET /estimate` returns the median, 10th-90th percentile and sample count of comparable finished jobs plus the wait range; return nothing below a minimum sample. Verify with tests on the observed 15 runs and on an empty account.
- [ ] 4.4 App: show the range before Send, with the sample count, and omit it when there is no basis; hide it from a scan already sent. Verify with tests and a device scan.
- [ ] 4.5 Cost: when `scan-cost-tracking` has measured per-job cost, add a cost range to the estimate and keep one model. Verify with tests on a scan with a measured cost.
- [ ] 4.6 Later: split the estimate by path and settings, then fit and validate a regression; keep medians until it beats them on held-out jobs.

## 5. Reconcile specs and overlapping changes

- [ ] 5.1 When this is applied, update `openspec/specs/scan-upload` (no automatic upload, no job from an upload) and `openspec/specs/scan-cloud-status` (uploaded and cancelled states, the estimate).
- [ ] 5.2 With `scan-runs`: make runs and browser uploads use the process route and update its trigger wording. With `scan-cost-tracking`: share the instance and timing fields and keep a single cost model.
- [ ] 5.3 Review the user-facing wording with the owner: Ready to send, Send to cloud, Discard, Start processing, Cancel, Delete, and the estimate sentence.
