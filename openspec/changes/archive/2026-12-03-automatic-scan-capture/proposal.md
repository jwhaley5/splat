# Proposal

## Why

Capturing a reconstruction dataset one shutter press at a time is tedious and makes it easy to leave gaps. A guided recording lets the user move continuously around an object and provides a source for later frame extraction.

## What Changes

- Add an iOS scan flow with a live camera preview, explicit start and finish controls, recording state, elapsed time, and silent video capture.
- Persist named scan records and completed recordings, and provide a library to review and share them.
- Preserve the existing photo capture and gallery, and handle permissions, interruption, save failures, and missing files without calling incomplete scans complete.
- Define an offline frame-extraction and COLMAP experiment as a separate follow-up; no reconstruction server or splat viewer is added by this change.

## Capabilities

### New Capabilities

- `scan-capture`: Create, record, persist, review, and share an iOS scan recording.

### Modified Capabilities

None. Existing photo capture remains unchanged.

## Impact

- `SplatStudio/src/` adds React capture and library screens and a versioned SQLite migration.
- `SplatStudio/Modules/Camera` extends the iOS camera module and generated Nitro bindings; native recording requires an Xcode rebuild and physical-device verification.
- Existing local photos and the Python image generation project remain independent.
