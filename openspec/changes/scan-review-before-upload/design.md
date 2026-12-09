# Design (draft)

## Context

A recording ends with a native `finished` event. `ScanStore.applyRecordingEvent` moves the scan from `recording` to `complete`, then `useScanRecorder` calls `startUpload` (`SplatStudio/src/features/Scans/api/useScanRecorder.ts`), which navigates to Review and immediately runs `uploadScan`. That asks `POST /scans/{id}/upload` for links (`splat/api/handler.py`, `upload_urls`), uploads `poses.jsonl` and `room.json`, then the video. The video's `Object Created` event matches the EventBridge rule in `splat/infra/trigger.tf`, whose target submits the Batch job directly. The job writes `status.json` and `output/summary.json`.

There is no decision point. `remote_state` mirrors cloud states and is adopted from the cloud by `library.ts`; `status` is only the recording lifecycle. Review's only upload action appears for `not_uploaded` and `upload_failed`.

## Decisions

### 1. Hold a finished scan in a local "ready to send" state

**A new local column, not a new `RemoteState`.** Add `scans.send_state` with `held`, `sending` and `sent` (plus a migration default). `remote_state` stays a mirror of the service: a held scan has no cloud record, and `library.ts` must not adopt a cloud state for it. The UI state "Ready to send" is `status = complete` and `send_state = held`.

`applyRecordingEvent` sets `complete` and `held` in the same step. `useScanRecorder` stops calling `startUpload`; finishing a recording only saves the scan and opens Review.

**Review is the decision screen.** A panel above the actions shows:

- duration, from `duration_seconds`;
- total size on the phone, from a new native call that returns the video, poses, room and lens sizes (the video is nearly all of it);
- whether ARKit poses exist (`posesExist`);
- whether a RoomPlan room exists (`roomExists`);
- optionally the lens report, for Camera-source scans.

The primary action is **Send to cloud**; **Discard** is outlined and asks for confirmation. A missing recording disables Send and offers Delete. The existing StageTimeline, draft, splat and recording actions stay as they are once the scan is in the cloud.

**Discard** deletes the local files (video, poses, room, lens, RoomPlan log) through a new native call, then the local row. On a scan that was never sent there is no cloud record to remove. On a scan with a failed send, Discard uses the cloud delete route below.

**The list says so.** `scanBadge` gets a "Ready to send" case before the cloud states, and `ScansList` counts held scans next to its ready count. Held cards do not poll the service and are not cloud-only; they open Review normally.

### 2. Send uploads, then asks for processing

`uploadScan` becomes two operations:

1. `sendScan`: set `sending`, request links with `defer: true`, upload poses, room and video in that order, set `sent`, then call `POST /scans/{id}/process`.
2. `requestProcess`: call the process route for a scan already uploaded, without uploading again.

On success the scan is `queued`. If the upload fails, the scan stays `sending` with `upload_failed` and Retry uploads again. If the upload succeeds but the process call fails, the service reports the scan as `uploaded` (not `queued`) and Review offers **Start processing**, which only calls the process route. This is the honest distinction the owner asked for: an upload is not a job.

### 3. The server starts GPU work only on the process call

Compare the two options:

| | (a) Keep the S3-triggered job, gate in the app | (b) Upload stores input, an authenticated process call submits |
|---|---|---|
| What can spend GPU time | Any video `PUT`, including a retry, a bug, a manual upload, the web uploader or an old build | Only an authenticated call for a scan whose video exists |
| Server-side intent | None | Recorded (`processRequestedAt`, `jobId`) |
| Duplicate protection | The event rule, with no job id to check | One conditional write claims the scan before `SubmitJob`; repeats return the same job |
| Input checks | None; the job can start before poses or room arrive | The video must exist before a job is submitted |
| Reprocessing and browser upload (`scan-runs`) | Needs a second trigger or a special key | Same route, with run settings in the body |
| Cancel | The job id is not stored today | Stored when the job is submitted |
| Failure if the app is wrong | Silent GPU spend | Nothing starts, and the app can retry |

Recommend **(b)**. The app must not be the only thing standing between a mistake and a GPU.

**Route.** `POST /scans/{id}/process`, JWT-authorized, owner check through `owned_item`:

- 404 when the scan is not the caller's.
- 409 when `scans/<id>/input/scan.mov` does not exist; no job.
- A conditional `UpdateItem` claims the scan (`jobClaim`, then `jobId`) only when there is no active claim; a second call returns the existing job id. If `SubmitJob` fails, the claim is released and the route returns an error the app can retry.
- `SubmitJob` uses the scan's bucket and `scans/<id>/input/scan.mov`, and the job name includes the scan id. The returned job id is stored on the row.
- The body is empty for now; `scan-runs` adds its settings object without changing the route.

**Status.** `build_status` changes precedence: a cancel marker or cancel request means `cancelled`; a `status.json` written after the job was submitted means its state; a claimed job whose status is older than the submission means `queued`; a video with no claim means `uploaded`; otherwise `not_uploaded`. The submission time matters because a retry reuses the scan's prefix and must not be masked by an older ready, failed or cancelled status. This also removes today's rule that a video alone means queued. Add `uploaded` and `cancelled` to the app's `RemoteState` union and labels.

**Transition and old builds.** The S3 rule cannot simply disappear while the old app is installed: its uploads would sit with no job. The safe order is:

1. Add the process route and a `processRequested` marker.
2. Move the EventBridge target off Batch onto a small dispatcher (the API handler is enough) that submits only when the scan has the marker. The old upload route sets the marker by default, so an old build keeps working. The new build sends `defer: true` and sets the marker only on Send.
3. Install the new build.
4. Disable the rule, then remove it, its role and its dead-letter queue.

While both paths exist, both use the same claim, so one scan still gets one job. Once the rule is gone, `defer` is no longer needed. The `POST /upload` route keeps its owner check and registration; it no longer implies processing.

### 4. Cancel and delete

**Cancel: `POST /scans/{id}/cancel`.** Owner-only. If the row has no `jobId`, or the job already finished, return the current state and submit nothing. A job submitted before this change has no stored id; it can only be cancelled from the console until it finishes, while every new job stores its id. Otherwise:

1. Write `scans/<id>/cancel.json` with the request time and user, and set `cancelRequestedAt` on the row.
2. Call Batch `CancelJob` for the stored job id.
3. Write `status.json` as `cancelled` and set the row's state.

The job checks for `cancel.json` before each stage and exits without overwriting a cancelled status. Batch cancellation is best-effort: a running job keeps its instance for a short time, so the time already used is real and is not hidden. Cancelling does not delete the input; the owner can send it again or delete it.

These two routes replace the cleanup the owner did by hand on 2026-12-08: terminate the Batch jobs, delete `scans/<id>/` and delete the table item.

**Delete: `DELETE /scans/{id}`.** Owner-only, and refused with 409 while a job is queued, starting or running (cancel first). It lists and deletes every object under `scans/<id>/` and `work/<id>/`, then deletes the table row. This includes runs and revisions if `scan-runs` or `scan-revisions` have added them. It is irreversible; the app asks once, then deletes its local recording too after the service returns success. A held scan that never left the phone is discarded locally and does not use this route.

"Owner-only" here means the scan's `ownerSub`; there is no separate admin. Another account gets 404, as every scan route does today.

### 5. Time estimate from recorded jobs

Observed on 2026-12-08 from the development account's 30 successful Batch jobs. The 15 full runs of 13 recordings with a usable video and job are below; the remaining jobs include reruns that skipped work (0.2-0.3 min) and the `exp-a`/`exp-b`/`exp-c` experiments, which are not comparable.

| Video (MB) | Video (s) | Queue wait (min) | Run (min) | Note |
|---|---|---|---|---|
| 86 | 69 | 5.9 | 5.3 | |
| 405 | 326 | 4.9 | 26.5 | |
| 500 | 401 | 4.9 | 29.2 | |
| 500 | 401 | 7.6 | 34.5 | same recording |
| 77 | 61 | 4.2 | 35.2 | |
| 75 | 60 | 5.6 | 13.8 | |
| 69 | 55 | 6.5 | 24.4 | |
| 244 | 222 | 7.5 | 7.5 | |
| 483 | 389 | 7.8 | 12.2 | |
| 468 | 376 | 6.6 | 9.8 | |
| 421 | 338 | 22.0 | 11.2 | Spot capacity shortage |
| 223 | 179 | 6.0 | 52.2 | |
| 223 | 179 | 4.9 | 26.3 | same recording |
| 293 | 235 | 5.2 | 28.7 | |
| 151 | 122 | 5.4 | 11.3 | |

What the data says:

- **Queue wait is fairly steady.** Excluding the Spot shortage, it is 4.2 to 7.8 min; with all 15 runs the median is about 5.9. The shortage run waited 22.0 min. An estimate should say "about 5 min to start, usually 4 to 8, longer when Spot capacity is short".
- **Run time varies widely and does not track size.** It is 5.3 to 52.2 min, median about 24.4, with most between 7.5 and 35.2. A 500 MB recording took 29.2 and 34.5 min; 483 MB took 12.2; 223 MB took 52.2; 77 MB took 35.2. Size alone is a poor predictor.
- **Likely causes are not recorded today.** Path (ARKit poses or COLMAP), frames sampled, training iterations, image resolution, floor plan and the code version probably explain much of the spread. That is a hypothesis, not something these jobs prove.
- **The 0.2-0.3 min runs are not evidence of speed.** They were reruns of finished scans that skipped work. Mixing them into an estimate would make it wrong.

**Record what the estimate needs.** For every job, write to `summary.json`:

- `timings_seconds`: download, frames, poses/COLMAP, training, export/upload, total. `status.json` already has stage start and end times; the summary makes them easy to compare across jobs.
- `inputs`: duration, width, height, fps, candidate and selected frames, ARKit poses used or not, focal prior and its source, target frames, sample fps, max width, steps requested and completed, early stop, floor plan on/off, reused dataset.
- `run`: instance type, Spot or On-Demand, image tag or git revision, start and end times.

The API adds queue seconds (process request to `jobStartedAt`) to the row. Add the fields the estimator reads (`totalSeconds`, `queueSeconds`, `selectedFrames`, `hasPoses`, `path`, `instanceType`, `imageTag`) to the scan row so one query is enough.

**Estimator.**

- First version: medians per pipeline path plus a wait range. The 15 observed runs do not record which path they took, so until new jobs do, use one overall range, shown only for scans with a duration in the observed range (about 55 to 401 s). Do not invent per-path medians. Show "usually 8-35 min to render (about 25 min typical), plus about 5 min to start", with the number of scans it is based on and the month. For a scan outside the range, say the range does not cover it instead of extrapolating.
- Next: split by path and settings once jobs record them; use the median and 10th-90th percentile of comparable finished jobs, widening the range when there are few samples. A regression on duration, selected frames, resolution, steps, path, instance type and image version is worth trying only when there are enough jobs to validate it on held-out jobs; keep medians until it beats them.
- The service computes the range (`GET /estimate`, owner-only, cached for an hour), so it improves without an app update. The app ships with the range above as its first value and uses it offline; if neither is available, Review omits the estimate.
- Never show a single number or a promise. The actual queue row and stage timeline replace the estimate once the job exists.
- Cost: only if `scan-cost-tracking` records a per-job cost, show a range derived from its measured cost per minute. Do not add a second price model, and do not turn the existing `estimateGpuCost` in `timeline.ts` into a pre-send promise.

### 6. Existing auto-upload code and scans in flight

- `useScanRecorder`: remove `startUpload` and its import.
- `uploadScan.ts`: keep the upload steps, add `requestProcess`, and stop setting `queued` before a job exists. Rename the entry point if it reads better (`sendScan`).
- `ScanReview`: replace the `canUpload` condition with Send (held) and Start processing (uploaded but not queued); keep upload Retry for a failed send.
- `ScanStore.reconcile`: keep converting a stale `uploading` row to `upload_failed`, with Retry. Do not touch `held`. A `sending` scan shows Retry, not a new review. An upload that was in flight when the app closed is already turned into `upload_failed` by `reconcile`; with this change its scan is `sending`, so Retry re-uploads and then calls process. No scan the owner already sent goes back through Review.
- `library.ts`: a held scan never adopts a cloud state. A sent scan behaves as today.
- `ScanCard` and `scanBadge`: add `held`; `remoteStatus`: add `uploaded` and `cancelled`, and do not poll `uploaded`.

Migration: add `send_state` defaulting to `sent` for existing rows; new rows start `held`. Then set `sending` where `remote_state` is `uploading` or `upload_failed`, and `held` where the scan is complete and `remote_state = not_uploaded` (these are the scans that never left the phone). Scans that are queued, processing, ready or failed stay `sent` and look exactly as they do now. No scan is sent backwards through Review.

### 7. Later: automatic sending

If the owner asks for it, a setting "Send new scans automatically" lives in the existing local `settings` table, is off by default, is per device, and warns that it spends GPU time without review. When on, a finished scan goes straight through the send flow and Review shows its progress. The default and the spec stay review-first.

## Risks / Trade-offs

- **Phone storage.** Observed recordings run from 69 MB to 500 MB. Held scans plus their duplicates can fill a phone. Show the held count and total size, warn when free space is low, and never delete a held scan without asking. The owner has not set a limit.
- **Deleting the app deletes unsent scans.** Recordings and the local database go with it; a scan that never left the phone cannot be recovered. Review should say "Kept on this phone until you send or discard", and an export to Files could be a later safety valve.
- **Cancel is best-effort.** A running job may use a little more GPU time, and a Spot instance may linger after the job stops. Delete is refused until the job is no longer active.
- **Delete is irreversible.** It removes the recording, poses, room, splat and runs. The app asks once and then deletes its local copy too.
- **Old builds during the rollout.** Until the S3 rule is disabled, an old build still auto-sends. The dispatcher and the shared claim keep that from creating a second job for a new build, but the old build's behavior is unchanged by design.
- **Web upload is different.** The browser has no phone-local hold. In `scan-runs`, a file is uploaded when chosen and processed only on Start; the server guard makes a dropped file harmless, but Review happens in the browser.
- **A failed process call leaves uploaded input.** The scan is honestly reported as uploaded, not queued, and Retry starts it without another upload. If the caller never retries, storage holds an unused video until deleted.
- **Estimates from old code versions.** The 15 runs span changing pipeline code and settings. The first range is deliberately broad; the image version and inputs let later estimates exclude old jobs.
- **Conflicting requirements.** `openspec/specs/scan-upload` still says uploads are automatic and start processing. That delta must land with this change or the specs will disagree.

## Open Questions

- Should Discard ask once or twice, and should it offer "Keep" as the default?
- How long may a scan stay ready to send, and what should the app do when storage is low: warn only, or refuse a new recording below a threshold?
- Should the app remind the owner about held scans (a count on the list only, or a local notification)? Notifications need permission and can nag.
- Should Delete remove only the cloud copy, leaving the phone recording, or both? Proposed: the cloud route removes the cloud copy; the app then removes the local copy.
- Is "usually 8-35 min, plus about 5 min to start" the right wording, or should the owner see a single typical number ("about 25 min") with the range beneath it?
- Should cancel be offered while a job is running, or only while it is queued? Proposed: both, with the cost caveat.
- Should the estimate appear only before Send, or also while queued? Proposed: the estimate before Send; the actual queue time after.
- Do `scan-runs` and browser uploads use the same process route and estimate, and should their settings narrow the estimate?
- Should cost wait for `scan-cost-tracking` entirely, or is a rough price range useful before then? Proposed: wait, so the app never shows two different cost numbers.
