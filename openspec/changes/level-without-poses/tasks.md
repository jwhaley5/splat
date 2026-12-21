# Tasks

## 1. Build (2026-12-21)

- [x] 1.1 `estimate_down` (right-axes plane normal, mean-down sign and fallback, refusals) and `rotation_onto` in `align.py`.
- [x] 1.2 `level_reconstruction` applied in `colmap.reconstruct` only when ARKit alignment returned nothing; summary and `alignment.json` fields.
- [x] 1.3 Tests in `tests/test_level.py`: gravity found through a 20 degree pitch with hand roll in an arbitrary frame; mean image-down shown to be off on a half turn; one-way fallback; refusal; rotation properties. Full suite passes (89).
- [x] 1.4 Checked on `room-test-1`'s real model: -21.0 degrees about X, matching the -20 set by hand Reproduce with `splat/scripts/level_model.py room-test-1` (176 frames, -21.0 about X, -0.5 about Z, median pitch 22.8 down).
- [x] 1.6 (2026-12-21) `level_reconstruction` tested on a synthetic pycolmap model tilted 21 degrees (cameras level, points turned with them) and on an empty model.
- Note: leveling runs inside `colmap.reconstruct`, so datasets saved before this change (including the ones the hill climb reuses) keep their old frame until they go through COLMAP again.
- [x] 1.5 Job image rebuilt (`splat/scripts/build-image.sh`).

## 2. Confirm

- [ ] 2.1 Process a new video-only scan (or re-run COLMAP on one) and open it in SuperSplat: it should stand upright with no hand rotation. Record `level_tilt_deg` from its summary.
- [ ] 2.2 Merge the spec delta into `openspec/specs/scan-alignment/spec.md` and archive this change.
