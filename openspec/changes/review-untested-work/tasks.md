# Tasks

Everything below is implemented and **UNTESTED on a device or in the cloud, and UNREVIEWED**, unless a line says otherwise. Do these after sign-in works.

## 1. Splat viewer

- [ ] 1.1 UNTESTED on device. Run View splat on a ready scan on the phone and the simulator; check orbit, pinch, two-finger move, double-tap reset and Reset view feel right, and tune sensitivities. (Checked so far: the renderer drew a recognizable, upright room headlessly on a Mac, in about 15 to 20 ms for 280k Gaussians.)
- [ ] 1.1a Reworked after the owner's first try (2026-12-06: gestures "lock in" one mode, buttons too big, name not useful). One `CameraGestureRecognizer` tracks every finger and compares only fingers present in both events, so adding or lifting a finger never jumps: one finger orbits; two or more pan, pinch toward the fingers and twist to turn, all at once; flicks coast to a stop. Pan follows the fingers exactly. Opens in landscape (portrait still allowed) and returns to portrait on leaving; starts at half the scene radius instead of 0.9. Chrome is one slim top bar: close plus name and size in a pill, small Reset and Save pills; the hint shows for 5 s. BUILT (iOS build clean), NOT YET RUN ON A DEVICE. Check twist direction, coast feel and sensitivities.
- [ ] 1.2 UNTESTED. Download path: progress, cache reuse on a second open, cache replacement for a rebuilt splat, the expired-link failure and Try again, and cancelling by leaving the screen. Verify each by hand.
- [ ] 1.3 UNTESTED. Memory and speed on a real 500k-Gaussian splat on the phone (about 130 MB file). Verify no termination and a steady frame rate.
- [ ] 1.4 UNREVIEWED code review: `SplatCloud.swift` (PLY parsing, covariance), `SplatRenderer.swift` (shader, sort, buffers), `SplatMetalView.swift` (gestures, download, lifecycle), `HybridSplatView.swift`, `SplatViewer.tsx`, the review screen changes.
- [ ] 1.5 Decide on a smaller splat for the phone and on spherical-harmonic colour. SH DONE in code 2026-12-06: the viewer reads `f_rest_*` (degree 1 to 3, gsplat's channel-major order, checked against gsplat 1.5.3 `export_splats`), stores it as half floats and evaluates it per Gaussian from the camera direction with the 3DGS constants. Checked headlessly on the Mac on `reconstructions/room-1/splat-local/room1.ply` (279k Gaussians, degree 3): the shader compiles and renders without artifacts, brighter and more neutral than base colour only (renders in `artifacts/sh-check/`). CONFIRMED on the owner's phone (2026-12-06): "looks so much better than I ever thought possible". Frame rate on a full 500k scan not measured. Smaller phone file still open.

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
- [ ] 4.2 Reworked capture layout (2026-12-06): one right-edge rail in every orientation, a "turn sideways" nudge in Scan mode when upright, and the plain camera's preview, photos and recordings follow the screen's rotation. BUILT, NOT YET RUN ON A DEVICE. Verify landscape both ways and portrait, for photos and Camera-source and ARKit scans, and that recordings play upright.
- [ ] 4.3 Owner reports poor 0.5x preview quality. Not diagnosed; the app now logs `Camera format:` (device, size, frame rates, binning, focus, preset). Read it on the phone at 1x and 0.5x and compare with the Camera app at 0.5x in the same spot.
- [ ] 4.4 Live capture hints (blur and light, feature-point dots). FIRST FIELD RESULT 2026-12-07: the owner's kitchen capture, made while the app prompted to slow down, was a good capture with a good result (scan 1000000000000-e7922778, "Kitchen capture with prompting to slow down", every frame placed). Thresholds (4 px blur, 250 lm, 1/35 s) still untuned.

