# Proposal

## Status

BUILT (2026-12-21), branch `experimental/hill-climb`. Code and tests are in; the job image is rebuilt. Not yet seen on a newly processed scan (see `tasks.md`).

## Why

A scan with no ARKit pose file (a Camera-mode scan, or one copied in from video only) keeps COLMAP's coordinate frame, whose "up" is whatever the first frames happened to be. The hill-climb winner for `room-test-1` opened in SuperSplat tilted by about 20 degrees and had to be turned by hand (X -20). We are still exploring video-only capture, so these scans should open upright without poses.

## What Changes

- **Level from the cameras.** When ARKit alignment did not happen, `align.level_reconstruction` estimates gravity from the registered cameras and rotates the model so gravity is along +Y (up along -Y, the same convention as an aligned scan). People film holding the phone level side to side, so each frame's right edge is near horizontal however far the phone is pitched; with cameras facing several ways, the normal of the plane those right axes lie in is the vertical. The mean image-down direction only picks the sign, or is used alone when every camera faces one way. Averaging image-down alone would keep a consistent pitch in the answer.
- **Rotation only.** No scale or translation: a leveled scan is still in model units, has no floor plan and does not claim metres.
- **Refuses when unsure.** Fewer than 3 cameras, or frames that disagree about down, leave the model as it was.
- **Recorded.** `summary.json` gains `leveled_from_cameras`, `level_method`, `level_tilt_deg`, `level_error`; `alignment.json` reports `up_axis: "-y"` for a leveled scan with `metric_scale: false`.

## Evidence

On `room-test-1`'s saved COLMAP model (176 registered frames, no poses) it chose `camera-right-axes` and turned the model -21.0 degrees about X and -0.5 about Z, against the -20 about X found by eye in SuperSplat. Afterwards the cameras' right axes are level to 0.034 (mean |y|), and the median camera pitch is 22.8 degrees down, which is what tilted the scene.

## Out of scope

- Scale for scans without poses.
- Re-leveling saved datasets: a job that reuses `dataset.tar` keeps the old frame until COLMAP runs again.
- Rolled or sideways-held captures; they would be refused or leveled wrongly, and are not how the app records.

## Impact

- `splat/pipeline/src/splat_pipeline/align.py`: `estimate_down`, `rotation_onto`, `level_reconstruction`.
- `splat/pipeline/src/splat_pipeline/colmap.py`: calls it when alignment is `None`; new summary fields.
- `splat/pipeline/tests/test_level.py`: 5 tests.
