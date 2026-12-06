# Tasks

Everything below is implemented and **UNTESTED on a device or in the cloud, and UNREVIEWED**, unless a line says otherwise. Do these after sign-in works.

## 1. Splat viewer

- [ ] 1.1 UNTESTED on device. Run View splat on a ready scan on the phone and the simulator; check orbit, pinch, two-finger move, double-tap reset and Reset view feel right, and tune sensitivities. (Checked so far: the renderer drew a recognizable, upright room headlessly on a Mac, in about 15 to 20 ms for 280k Gaussians.)
- [ ] 1.2 UNTESTED. Download path: progress, cache reuse on a second open, cache replacement for a rebuilt splat, the expired-link failure and Try again, and cancelling by leaving the screen. Verify each by hand.
- [ ] 1.3 UNTESTED. Memory and speed on a real 500k-Gaussian splat on the phone (about 130 MB file). Verify no termination and a steady frame rate.
- [ ] 1.4 UNREVIEWED code review: `SplatCloud.swift` (PLY parsing, covariance), `SplatRenderer.swift` (shader, sort, buffers), `SplatMetalView.swift` (gestures, download, lifecycle), `HybridSplatView.swift`, `SplatViewer.tsx`, the review screen changes.
- [ ] 1.5 Decide on a smaller splat for the phone and on spherical-harmonic colour.

## 2. Room size

- [ ] 2.1 UNTESTED in the cloud. Run a real job and read `dimensions` from `summary.json` and `status.json`; compare width, depth and height with a tape measure. (Checked so far: unit tests on synthetic rooms pass.)
- [ ] 2.2 UNTESTED. Retrain from a saved dataset made after this change and confirm metres are kept; check an older dataset reports unscaled.
- [ ] 2.3 UNTESTED on device. The review screen and viewer show the size only for metric scans.
- [ ] 2.4 UNREVIEWED code review: `dimensions.py` thresholds (opacity, trim, minimum count), `train.py`, `colmap.py`, `run_job.py`.

## 3. Lens choice and stabilization

- [ ] 3.1 UNTESTED on device. On a phone with an ultra-wide camera: the 1x / 0.5x switch appears in Photo and Camera-source scans, not in ARKit scans; switching restarts the preview; locked during recording and photo capture.
- [ ] 3.2 UNTESTED. Compare a Camera-source scan at 1x and at 0.5x of the same room: frames registered, alignment, and the splat. Note that Camera-source scans have no scale.
- [ ] 3.3 UNTESTED. Confirm stabilization is off in a recording (frames are not cropped or warped).
- [ ] 3.4 UNREVIEWED code review: `HybridCamera.swift` lens and input swap, `useCaptureMode.ts`, `ScanCamera.tsx`.

## 4. Specs

- [ ] 4.1 After testing, archive this change so the three capabilities join the main specs, and correct any requirement the testing disproves.
