# Design (draft, to discuss)

## Context

`ARScanRecorder` owns one `ARSession` and is its delegate: every frame it keeps (30 a second) goes to an `AVAssetWriter` and one line of `poses.jsonl`. The pipeline fits COLMAP to ARKit (`align.py`) and writes the model in a final frame where up is -y (`FINAL_FROM_ARKIT`). See proposal.md.

## Decisions (proposed)

**Same world, no second fit.** RoomPlan's and ARKit's planes are expressed in the ARSession's world coordinates, which is the world of `poses.jsonl`. Applying `FINAL_FROM_ARKIT` puts them in the splat's frame directly.

**Prototype the shared session first.** The risk is RoomPlan taking over the `ARSession` delegate (the recorder needs every frame) or changing the configuration (video format, frame rate) the recording depends on. A device spike answers it: start RoomPlan on the recorder's session, record 30 s, check frame count, pose lines and RoomPlan's result.

**Plane detection as the fallback, recorded not interpreted on the phone.** The phone writes raw anchors (centre, extent, transform, alignment, classification when available); the pipeline turns them into walls, so the logic is testable and can improve without an app update.

**Splat-derived outline for everything else.** Gaussians above the floor and below the ceiling, weighted by opacity, projected to the floor; walls are the strongest lines in that density image under the assumption that most walls meet at right angles.

## Open Questions

- Answered 2026-12-07: the owner has an iPhone 16 Pro Max (MYW33LL/A), which has LiDAR, so tier 1 can be tried now.
- Does RoomPlan on a shared session keep the video at the same resolution and 30 fps, and how hot does the phone get with both?
- Answered 2026-12-08: coaching shows, but in its own short pass after the walk, never during the splat walk (see "Guided floor-plan pass").
- How should the plan be drawn: architectural (walls, door swings, dimensions) or overlaid on the splat's top view, or both?

## Guided floor-plan pass (task 2.5, decided 2026-12-08)

A separate, short RoomPlan pass with Apple's `RoomCaptureView` (live outlines, coaching, a 3D preview to approve), on the
recorder's own `ARSession` (`RoomCaptureView(frame:arSession:)`, iOS 17+), started only when the user asks for it. The walk
never runs RoomPlan. This replaces the silent RoomPlan run (coaching off) behind "+ Floor plan", which is the likely
cause of the layout errors in 2.4.

### Flow

1. **"+ Floor plan" becomes a preference only.** `setFloorPlan` writes the setting; it no longer starts or stops
   RoomPlan. No `RoomCaptureSession` exists while the preview is open or while the walk records. The recorder logs the
   AR configuration at begin and end, so a run that quietly starts RoomPlan would show.
2. **Stop.** The video is closed and the `finished` event carries `floorPlanRequested` (recorded on `Recording`, not
   read from the current toggle). The scan screen stays open with the live preview and shows one question above the
   record button: "Scan saved. Map the floor plan now? About 30-60 s in this room." with **Map now** and **Not now**.
   The session is only being previewed, exactly as it was before Record, so this costs nothing new.
3. **Map now.** JS calls `camera.startFloorPlanPass(id, relativePath)`. Native presents a full-screen
   `FloorPlanPassController` holding `RoomCaptureView(frame: recorder.session)` and starts its
   `RoomCaptureSession` with coaching on. The recorder stays the session delegate (the 1.1 spike saw that when RoomPlan
   started at preview; re-check with the view). The recording is already closed, so no video frame and no pose line can
   be affected.
4. **End of pass.** Done stops the capture (`pauseARSession: false`, keeping the session for the recorder), the view
   post-processes and shows its 3D preview, and Save encodes the approved `CapturedRoom` (same `JSONEncoder` as the
   spike; no second `RoomBuilder`, the view has already processed it) atomically to `Scans/<id>.room.json`. The log is
   written, `roomSaved` is emitted, and only then is the controller dismissed.
5. **Not now, Cancel or failure.** `roomSkipped` or `roomFailed` is emitted. In every case JS leaves the scan screen for
   Review once, on the first terminal event, and the upload carries on (with or without a room).
6. **Later from Review.** Review shows **Map floor plan** only for the scan just recorded and only while the AR session
   is still the one that recorded it (see "same session" below). It presents the same controller over Review. If the
   session is not the same, there is no button, just one muted line: "A floor plan can only be added in the same camera
   session as the walk; to add one, scan the room again." Starting a fresh session is deliberately not offered: a room
   in a new world would not align with the splat, which is worse than no plan, and the pipeline already has a fallback.
   The scan uploads without a room and gets the splat-derived outline (2.2).
7. **Same session** means: `ARScanRecorder` keeps a `generation` counter, incremented in `run()` (a fresh
   `ARWorldTrackingConfiguration` with `.resetTracking, .removeExistingAnchors` is a new world), and each `Recording`
   stores the generation it began in. The recorder remembers `id -> generation` for the last few scans.
   `startFloorPlanPass` refuses unless that generation equals the current one. Pausing (leaving the camera for Review)
   keeps the generation, so the Review path is real. Reopening the camera, relaunching the app, or an ARKit interruption
   (conservatively also bumps the generation: the world may have relocalized) makes it unavailable. The pass resumes the
   paused session through RoomPlan's own `run`; whether that keeps the world is the first thing to test (see Risks).

### Native interface

Same shape as the rest of the module (`Camera.nitro.ts` spec, `HybridCamera` implementation, callbacks wrapping a
`view.on...` closure and `callSync`):

```
onFloorPlanEvent?: (event: string) => void   // JSON {type: "roomSaved"|"roomSkipped"|"roomFailed", id, message?}
/** Whether this scan can still be mapped in the AR session that recorded it. */
floorPlanCanMap(relativePath: string): boolean
/** Presents the guided RoomCaptureView pass on the recorder's session. Throws while a pass is showing or when the session has moved on. */
startFloorPlanPass(id: string, relativePath: string): void
/** Resolves when this scan's floor-plan attempt has a definitive outcome. */
waitForRoom(relativePath: string): Promise<string>   // "saved" | "skipped" | "failed" | "none"
```

- A presented `UIViewController`, not a Nitro native view: the pass is transient, full screen, mostly Apple's own
  coaching UI, and the module already presents `PhotoPreviewController` this way (`showPreview`, walking to the topmost
  presenter). There is no React Native chrome to compose; the only app UI is a Save/Cancel bar over the view.
- `startFloorPlanPass` needs `id` for the file name and `relativePath` for the path check, like `startRecording` and
  `uploadRoom`. `HybridCamera` presents it; `CameraPreview` exposes its recorder's session and the generation check.
- Implementation lives beside the existing RoomPlan code: `RoomPlanSpike` becomes the pass (type renamed, same file to
  avoid a project file change), keeping its summary log line. One pass object, created per request, owned by the
  presented controller; no static keep-alive list.
- After changing the spec: `bun run nitro-ui prepare`, then the Xcode build fails until `HybridCamera` implements the
  new members. `nitro-ui upgrade --json` first, per `SplatStudio/AGENTS.md`.

### File and upload contract

- Paths come from `CaptureFiles` once: `roomURL` already exists; add `roomLogURL` for `Scans/<id>.roomplan.log`.
  The room keeps its `Scans/<id>.room.json` name, so `floorplan.py` and the API need no change.
- The room is written only for a finished recording: the pass can only start from a `finished` event or from Review.
  An interrupted or discarded recording never gets one (this narrows R4).
- `roomSaved` is emitted only after the encoded file is on disk. The pass stays on screen, with Save disabled, while the
  room is being built and encoded, so there is no async tail after the UI is gone. This is what removes the 3 s gap
  behind R1.
- `waitForRoom` never times out. It resolves immediately with `"saved"` if the file exists, with the in-memory terminal
  state if the pass already ended, and with `"none"` when this app run never offered a pass for the scan (older scan,
  app relaunch). It is pending only while a pass is running. A force-quit loses the waiter; a later retry gets `"none"`
  and uploads by `roomExists` as today.
- `uploadScan.ts` awaits `waitForRoom` before `requestUploadUrls` (so the presigned links are fresh), then uploads the
  room before the video when the result is `"saved"` and `roomExists` agrees. The existing timeout-based R1 wait, if it
  lands, is deleted.

### The 1b findings this design touches

- **R2 (second recording in the same preview gets no room): removed.** Nothing is started with the preview, and each
  recording gets its own offer after its own Stop, so there is no long-lived RoomPlan handle to lose. Residual: the
  offer and the pass state are keyed by scan id, not by a single global handle.
- **R5 (turning the floor plan off and on starts a second session while the first builds): removed.** The toggle is a
  preference; it cannot start anything. One pass exists at a time, enforced by a state machine
  (`idle -> presenting -> capturing -> building -> done`); a second `startFloorPlanPass` while not `idle` throws and JS
  keeps showing the current pass. Residual: `building` must be a real state, entered when the capture stops, or a fast
  Done then Map could still overlap.
- **R6 (pause before RoomPlan is stopped): removed for the old path.** `pause()` no longer stops RoomPlan because none
  runs in the preview. Residual, now in one place: tearing down the pass must stop it on the main thread before
  `session.pause()`, without a dispatch hop, and the pass must do the same when the app resigns active or the
  controller is dismissed. That ordering is a test, not an assumption.
- **R7 (log buffer leaks into the next scan): removed.** The log belongs to the pass: a fresh buffer at pass start, one
  writer, flushed to `<id>.roomplan.log` at every terminal outcome. The static `lines` array and its
  "clear only when a recording was attached" rule go away.

### Risks and unknowns (verify on device)

- **ARSession handoff and delegate ownership.** The 1.1 spike with `RoomCaptureSession` showed the recorder still the
  delegate and the video untouched, but `RoomCaptureView` is a different consumer (it renders too). Check
  `session.delegate === recorder` before, during and after the pass, and that the recorder gets frames again
  afterwards. If the view takes the delegate, the design needs a delegate proxy in the recorder.
- **What RoomCaptureView does to the session configuration.** The spike saw `sceneReconstruction` turned on and the
  format unchanged (1920x1440@60). The walk is already recorded, but the next scan in the same preview must get a fresh
  configuration (`recorder.run()` builds one), and the preview's `ARSCNView` must still render after the pass.
  Print `session.configuration` before and after and compare.
- **World continuity across the pass, and across pause.** The room can only align if the world origin does not move.
  Record a scan, run the pass, then compare a printed camera transform against the last pose line (and a wall's
  position against a tape measure). Repeat after a pause (Review path). If RoomPlan's `run` resets tracking, the
  Review path is dropped and only the post-Stop offer remains; if it relocalizes with drift, the pass must start only
  while the session is still running (before navigation).
- **Two views on one session.** The recorder's `ARSCNView` stays mounted behind the modal. Both may render the feed;
  watch heat and whether RoomCaptureView's image is correct. If not, detach the AR view (`session = nil`, reattach on
  dismissal) for the duration of the pass.
- **`RoomCaptureViewDelegate` details.** `captureView(shouldPresent:error:) -> Bool` and
  `captureView(didPresent:error:)` are the two callbacks (verify signatures against the SDK in use); the built-in
  preview and its Save path are RoomPlan's UI, so the pass bar must not double-finish. A dismissed controller with no
  `didPresent` must still end in `roomFailed`.
- **Thermal and battery.** A 30-60 s LiDAR + render pass after a long walk adds heat on top of a full scan. The phone
  may already be warm; one bad pass should not lose the scan. Check two back-to-back walk+pass runs on the 16 Pro Max.
- **No LiDAR / older iOS.** `roomExists`/`floorPlanAvailable` already gate the control; the offer and the Review
  action must be absent, not dead. Non-LiDAR phones keep the old behaviour (no plan until 2.2).

### Device test plan

1. **Baseline guided pass**: one 30 s walk with "+ Floor plan" on, Map now, walk the room slowly. Pass when: the pass
   shows coaching and live outlines; Save writes a room of 4+ walls; the room's walls sit around the recorded camera
   path; `floorplan.py` on the export looks like the room (the optional check in 2.5).
2. **No RoomPlan during the walk**: log lines show no `RoomCaptureSession` before Map now, and the recording keeps
   ~30 fps with no gaps over 100 ms. Pass when frame count and fps match a no-floor-plan baseline within 2%.
3. **World continuity**: print the session's camera transform at Stop and again at pass start; compare with the last
   `poses.jsonl` line. Pass when the position and heading agree within a few cm/degrees. Repeat from Review (paused
   session) and record whether tracking resets or relocalizes.
4. **Review path**: Stop, Not now, open Review, Map floor plan. Pass when the button appears and the resulting room
   aligns as in 3. Then reopen the camera and check the old scan's Review no longer offers it (generation changed).
5. **Second scan, same preview**: after a pass, record again; the second scan gets its own offer and room, and the
   first room is not overwritten. Check both files.
6. **Skip, cancel and failure**: Not now (no room, upload starts, Review says no plan), Cancel during capture, and
   Cancel at the preview. Pass when each ends in exactly one terminal event, the upload proceeds, and no partial
   `room.json` exists.
7. **Upload ordering**: watch the server receive `input/room.json` before the video for a saved pass; with the room
   removed, the job still runs. Pass when the plan is in the first job without a manual upload.
8. **Heat**: two walk+pass cycles; note thermal state and any dropped frames. Acceptable: no thermal warning, second
   scan still 30 fps.
9. **Fallback**: on a non-LiDAR phone (or with `isSupported` false), no toggle, no offer, no Review action; scanning
   and upload unchanged.
