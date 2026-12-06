# Design

## Context

The current iOS camera module owns an AVFoundation photo session and exposes a Nitro UI view to the React app. Photos are indexed in a version-1 SQLite database, and files live in the app's Documents directory. The user runs Xcode builds and device validation. See the proposal for scope and the scan-capture spec for behavior.

## Goals / Non-Goals

**Goals:** Establish a recoverable local recording and scan-library workflow without breaking existing photo capture.

**Non-Goals:** Video frame extraction, COLMAP integration, 3D reconstruction, ARKit tracking, cloud services, and Android camera support. No coverage or tracking-quality claim is made.

## Decisions

### One camera session with a movie output

Extend the existing iOS camera module with an AVFoundation movie-file output and serialized session operations. The native API reports lifecycle events and finalized file information; React controls the visible state and elapsed-time display. Reject overlapping capture operations and avoid reconfiguring the session while a recording is active. This reuses the existing preview and permissions; a separate camera session risks competing for the device. Confirm orientation and codec behavior on a real iPhone.

### Recording state and crash recovery

Track scans with a stable ID and explicit recording, finalizing, complete, interrupted, and failed states. Save to an app-owned relative location; do not treat a recording as complete until AVFoundation reports successful finalization and the file is present. Persist state transitions and reconcile incomplete states on restart. A crash between file finalization and the database commit is represented as interrupted; retain the file for recovery rather than claiming success or deleting it. This favors honest status over guessing from file existence.

### SQLite migration and file ownership

Add a transactional version-2 migration to the existing database, preserving `photos`. Store scan name, created timestamp, state, relative path, duration when finalized, and optional error information. Keep video bytes in app-owned storage and validate paths before opening or sharing. A separate scan table is more appropriate than treating videos as photos. If file creation and database persistence diverge, surface an incomplete state and preserve recoverable content.

### React-owned workflow and native preview

Add scan capture and library screens in TypeScript, retaining the existing photo screens. Use native platform preview/share facilities for completed files, with errors surfaced to React. The first iteration uses a default name and lets the user edit it; no custom media player is needed.

## Risks / Trade-offs

- [Video frames may be blurry or compressed] → Test slow, well-lit captures and compare extracted frames against still photos in a later experiment.
- [App termination between file and database writes] → Persist transitions, reconcile on restart, and preserve unconfirmed files.
- [Native code generation can leave Xcode's package graph stale] → Generate bindings before the user's build, avoid unnecessary spec churn, and identify when package resolution is needed.
- [Device storage can fill while recording] → Surface recording/finalization errors and never mark a failed recording complete.
- [Camera interruption or view unmount] → Serialize lifecycle operations and record explicit failure or interruption; verify on device.

## Migration Plan

Apply the version-2 database migration transactionally; keep the existing photo table and files. If the new code is rolled back, the older app must not silently reset the database version; retain data and document any compatibility restriction. Existing recordings and photos are not deleted by migration.
