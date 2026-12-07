# Proposal

## Why

The app's in-app Gaussian splat viewer (`SplatStudio/Modules/SplatView`) has no equivalent in the NitroUI ecosystem: the community index at https://www.nitro.directory/ (list in `simek/nitro-directory`, `nitroui-libraries.json5`) has no 3D or splat viewer, and npm and GitHub have no Nitro splat package. Publishing it as `nitro-ui-splat` gives other NitroUI apps a native viewer and gets the code more eyes. The owner chose the name, a public repo under their personal GitHub (`project-owner`) with the MIT licence, and to extract it only after the reworked viewer is confirmed on a phone.

## Status

FUTURE PLAN, not scheduled (owner, 2026-12-06). Recorded so the direction is not lost; no work is planned until the owner picks it up. When it starts, it comes after the viewer rework is confirmed on a phone (review-untested-work tasks 1.1 and 1.1a). Nothing is public.

## What Changes

- The `SplatView` module becomes general: options for background colour, the scene's up axis, the starting camera, and opt-ins for landscape and for turning off the stack's swipe-back, which the app turns on. Splat Studio defaults move into the app.
- Load from a local file as well as an HTTPS link. A general cache key rule replaces the scan-specific `<scanId>_<version>` eviction, which the app keeps by passing a group.
- A standalone public repo `nitro-ui-splat` with the package, an example app, README, MIT licence and the credit for any adapted code, published to npm.
- A pull request adding it to the NitroUI directory.
- Splat Studio depends on the published package instead of its in-repo module.

## Capabilities

### New Capabilities
- `splat-viewer-package`: a reusable NitroUI view that shows a Gaussian splat.

### Modified Capabilities
- None. The app's `splat-viewer` behaviour stays the same.

## Impact

- `SplatStudio/Modules/SplatView` (Swift and TS), `SplatStudio/src/features/Scans/SplatViewer/SplatViewer.tsx`, `SplatStudio/package.json`.
- A new public GitHub repo and npm package owned by the owner.
- Out of scope for the first release: Android, spherical-harmonic colour, `.splat` / `.spz` / `.ksplat` formats, GPU sorting.
