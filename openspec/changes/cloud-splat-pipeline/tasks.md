# Tasks

## 1. Capture screen and poses

- [x] 1.1 One capture screen with Photo | Scan and ARKit | Camera switches; remove the separate camera screen. Verified by typecheck and app tests; on-device check pending (see 6.2).
- [x] 1.2 ARKit scans save a per-frame pose file beside the video. Verified by the pose file contents on the phone (1.3 MB for a 3-minute scan).
- [ ] 1.3 Confirm on a phone that switching ARKit to Camera and back works, and that Camera-source recordings play upright.

## 2. Upload and API

- [x] 2.1 Scan service (Lambda + HTTP API) with shared-key auth, id validation and presigned upload links. Verified with curl: unauthorized request rejected, links returned.
- [x] 2.2 Native upload method and automatic upload after a recording is saved. Verified by a real upload from the phone (212 MB video and poses reached storage, job started).
- [x] 2.3 Mark scans left as uploading at app start as upload failed so they can be retried. Verified by a unit test of `reconcile`; the on-device check comes with the next native rebuild.

## 3. Cloud job

- [x] 3.1 Terraform: storage, trigger, Batch GPU Spot, API, secrets, build project. Verified by apply and by an upload starting a job.
- [x] 3.2 Frame selection and COLMAP with exhaustive matching and a registration gate. Verified in the cloud on a real scan (stages ran, timings recorded).
- [x] 3.3 Status record with stage history; dataset cache for retraining. Verified by unit tests and live status during a run.
- [x] 3.4 Train with gsplat on the GPU and write the splat and summary. Verified: a from-scratch job on the phone scan reached ready in 31 min (job 9f63d280); the splat opens in the SuperSplat viewer.
- [x] 3.5 Confirm COLMAP used the GPU in the cloud. Verified: `colmap_gpu` is true in the summary. It did not make COLMAP faster overall (21 min in the from-scratch run), so COLMAP is now the main bottleneck (see group 7).
- [ ] 3.6 Write a failed status when a job dies without writing one (rule on Batch job failure) and replace the raw training error with a plain-language message.

- [ ] 3.7 Keep the registration and alignment figures when a job fails after COLMAP (write a partial summary next to the cached dataset). Verify by failing a job at training and reading the figures from storage.

- [ ] 3.8 Draft splat during training (code written, not yet run). Verify on a real job: `output/scene-draft.ply` appears after the draft step while training continues, the app shows the draft button, and the draft is gone when the scan is ready.
- [x] 3.9 Training speed knobs (Gaussian cap, early stopping, image size) and a training curve in the summary. Verified by four variants on the cached dataset: a 500k cap at 960 px with early stopping trained in 270 s at PSNR 24.53, versus 3124 s at 22.83 uncapped; those are now the defaults.

- [x] 3.10 Never lose a scan to a damaged pose file, and expire saved reconstruction results after 7 days. Verified by pose-parsing tests and by the lifecycle rule applied to the `work/` prefix. Input videos are not yet expired (needs a key layout change or tagged uploads).

## 4. Alignment

- [x] 4.1 Fit and apply the ARKit alignment with trust checks. Verified by unit tests on synthetic paths (scale, outlier rejection, straight line, noise).
- [x] 4.2 Verify on the real phone scan: scale gives a believable room size, residual is a few centimetres, most frames are used. Verified: scale 0.2298, residual 1.7 cm, 237 of 239 registered frames used; camera path 2.1 x 0.6 x 2.4 m.

## 5. App status display

- [x] 5.1 Cloud state columns (migration 3), polling, stage timeline and live timers. Verified by migration and timeline unit tests.
- [x] 5.2 Scan list redesign. Verified by unit tests for the chip and date logic; visual check on a phone pending (see 6.2).
- [x] 5.3 View and download buttons for a ready scan. Verified to compile; opening in the viewer is unverified.

## 6. Image build and integration

- [x] 6.1 Job image built in CodeBuild as a base layer plus a thin code layer, with import smoke tests. Verified by a build that passed the smoke test.
- [ ] 6.2 End to end from a phone: record, auto-upload, watch the timeline, open the splat. Verify on a device after a full native rebuild.
- [ ] 6.3 Document how to operate and deploy it (done in `docs/status-2026-12-06.md` and `splat/README.md`); keep them current as the pending items above close.

## 7. COLMAP speed experiments

These change how long reconstruction takes, not what it must do. Record each result (time and registered frames on the same scan) in `docs/status-2026-12-06.md` or its successor. If one is adopted and changes observable behavior, update the `scan-processing` spec in the same change.

- [ ] 7.1 Save COLMAP's database with the cached dataset so mapper variants can be tried without repeating the 7-minute matching. Verify a retrain-style job can load it and run the mapper alone, and that the cache size is acceptable.
- [ ] 7.2 Try the GPU bundle adjustment option (`ba_use_gpu`) with a fallback to the CPU when the build does not support it. Verify with a job that logs which one ran, and compare mapping time against the CPU run on the same database.
- [ ] 7.3 A/B the global mapper (`global_mapping`) against the incremental mapper on the phone scan and the room scan. Verify by comparing mapping time, registered frames (gate: not worse than the incremental result) and alignment residual; adopt only if it holds up on both scans.

## Workflow follow-up

- Archive this change after 3.4, 4.2 and 6.2 pass.
