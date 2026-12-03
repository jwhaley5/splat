# Tasks

## 1. Scan storage

- [ ] 1.1 Add a transactional version-2 migration for scan records while retaining version-1 photos; verify migration from a populated v1 database and fresh creation.
- [ ] 1.2 Add scan creation, naming, status transitions, and retrieval; verify round trips and that invalid transitions do not report completion.
- [ ] 1.3 Reconcile unfinished scans and missing files without deleting saved content; verify restart and missing-file cases.

## 2. iOS recording

- [ ] 2.1 Extend the existing camera module with one silent movie output and explicit recording lifecycle events; regenerate bindings and verify contracts with typecheck and a native build performed by the user.
- [ ] 2.2 Handle permission denial, concurrent start, interruption, finalization, and storage errors; verify failed and incomplete recordings are not marked complete.
- [ ] 2.3 Preserve still-photo capture while recording operations are serialized; verify switching between scan and photo modes on a physical iPhone.

## 3. React capture and scan library

- [ ] 3.1 Add scan preview, guidance, start/finish controls, recording state, elapsed time, and finalization feedback; verify each visible state on an iPhone.
- [ ] 3.2 Add scan naming and a library showing name, date, duration and status; verify records survive an app restart and missing files are identified.
- [ ] 3.3 Add native preview and share for completed recordings; verify a saved recording opens and can be shared on the user's iPhone.
- [ ] 3.4 Update app documentation for silent recording, scan storage, recovery behavior and the existing photo flow; verify setup and instructions match the implementation.

## 4. Integration validation

- [ ] 4.1 Run TypeScript checks and prepare Nitro bindings; report whether Xcode package resolution is needed without starting an Xcode build.
- [ ] 4.2 Have the user run the iOS build and physical-device checks for silent video, orientation, capture lifecycle, permission denial, interruption, and existing photos; record any unverified scenarios.
