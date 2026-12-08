# Tasks

PLANNED (2026-12-07). Answer the open questions in design.md first.

## 1. Spike

- [x] 1.1 DONE 2026-12-07, second run (scan `1000000000000-945c2282`, floor plan on): RoomPlan saved the room (102 KB JSON): 4 walls 4.90 / 4.25 / 4.69 / 4.16 m, 3 doors, 0 windows, 10 objects (bed, sofa, 5 storage, table, 2 televisions, one of them misplaced outside a wall), section "bedroom". Recording unaffected: 10,136 frames, 30.0 fps, max frame gap 33 ms, recorder stays the delegate; RoomPlan turns on scene reconstruction (24). Room and poses share ARKit's world: wall centres surround the camera path and RoomPlan's own room centre; `referenceOriginTransform` (a 40 degree turn) is merge metadata, wall transforms are already in world space. A first top-down plan (walls with lengths, doors, furniture boxes, camera path) was drawn from them locally. Open: 42 "initializing" frames at the very start of the recording (1.37 s, no re-anchor), and one 0.5 m ARKit correction at 145.5 s with tracking normal (cause unverified). First run, for the record:
- [ ] (superseded) 1.1 RAN 2026-12-07 (scan `1000000000000-034e3116`, 6:16, RoomPlan on). Recording health is unaffected: 29.98 fps (baseline 29.99), no gaps over 100 ms (max 67 ms), blur 4.17 px (baseline 4.23); the recorder stays the session delegate; AR configuration unchanged (1920x1440@60, gravity). One side effect: 1.2 s of "initializing" then a 1.9 m world re-anchor at 2.03-2.07 s (likely RoomPlan starting with recording while the camera warms up; owner saw a choppy start). Still unknown: whether RoomPlan built a room (console stopped capturing after 1.5 s; the room file is on the phone). The phone had no room file: the recorder released the RoomPlan run on stop and RoomPlan's weak delegate got the result after it was gone. FIXED 2026-12-07 (built, not run): the run keeps itself alive until the room is saved; RoomPlan starts with the preview (`ARScanRecorder.run`) and the recording attaches its output; the log is also written to `Scans/<id>.roomplan.log`; the scan screen disables Record for ARKit scans while tracking is initializing, relocalizing or not available, and shows "Hold steady…". Next: one more scan, then read `<id>.room.json` and `<id>.roomplan.log` off the phone with `xcrun devicectl device copy from`. Originally: `Modules/Camera/ios/RoomPlanSpike.swift` (flag `RoomPlanSpike.enabled`, on), hooked into `ARScanRecorder` begin/end/pause; saves `Scans/<id>.room.json`, logs "[roomplan-spike]" lines. Owner's phone: iPhone 16 Pro Max (MYW33LL/A), LiDAR. On a LiDAR iPhone: RoomPlan on the recorder's ARSession during a 30 s scan. Check frame count, fps, pose lines, phone temperature, and that `CapturedRoom` encodes to JSON.
- [ ] 1.2 Without LiDAR: plane detection on during a scan; record anchors; check frames and poses are unaffected.

- [x] 1.3 DONE 2026-12-07 (built; not yet seen on the phone): floor plan as an on/off choice on the scan screen, for ARKit scans on LiDAR phones only ("Splat only" / "+ Floor plan"), with a one-line explanation of each; remembered between launches (UserDefaults), off by default; RoomPlan starts or stops at once when changed before recording; refused while recording. Camera interface: `floorPlanAvailable()`, `floorPlanEnabled()`, `setFloorPlan()`. The compile-time switch is gone. App tests 36 pass, tsc, Xcode build.

## 1b. Code review findings (2026-12-07, review of the floor-plan commits; fix first next session)

- [ ] R1 HIGH: the upload starts as soon as the recording finishes, but RoomPlan writes `<id>.room.json` about 3 s later (async RoomBuilder; 23:04:08 vs 23:04:11 on the real scan), so `roomExists` is false and the room is never sent. Fix: the recorder reports when the room is saved (or failed) and the upload waits for it, with a timeout.
- [ ] R2: a second recording in the same preview gets no room while the control still says "+ Floor plan". Restart RoomPlan between recordings (before Record is enabled again) or show that the floor plan needs the camera reopened.
- [ ] R3: Record can stay disabled after the scan screen remounts: JS starts at "initializing" and native only sends tracking on change. Send the current state when the callback is set.
- [ ] R4: an interrupted or discarded recording still gets `room.json` and `roomplan.log` written; delete them with the recording.
- [ ] R5: turning the floor plan off and on quickly starts a second RoomCaptureSession on the same ARSession while the first is still building. Wait for the first to finish.
- [ ] R6: `pause()` pauses the ARSession before RoomPlan is stopped (main-queue hop). Stop RoomPlan first.
- [ ] R7: the spike log buffer is only cleared when a recording was attached; earlier previews' lines end up in the next scan's log. Clear it per RoomPlan run.
- [ ] R8: `floorplan.py` puts labels from the uploaded room into the SVG without XML escaping (broken drawing, or script when the SVG is opened directly); `write()` should catch everything as its docstring says.
- [ ] R9: room path and the `floorPlanEnabled` key are built twice (recorder vs `CaptureFiles.roomURL` / `CameraPreview`); use one each. A doc comment in `HybridCamera.swift` slid onto `floorPlanEnabled`.
- [ ] Later (infra idea, not yet the owner's call): an On-Demand fallback in the GPU queue for Spot shortages (a job waited 18 min on `UnfulfillableCapacity` on 2026-12-07).

## 2. Pipeline

- [x] 2.1 DONE 2026-12-07 for RoomPlan (planes.jsonl later): `floorplan.py` turns `input/room.json` into the final frame, squares it to the walls, and writes `floorplan.json` and `floorplan.svg` (walls with lengths, doors, windows, openings, furniture, floor area, wall height); `run_job.make_floor_plan` uploads them and adds `floor_plan` to summary.json and `hasFloorPlan` to the status, never failing the job. 9 unit tests on a synthetic room (lengths, squaring, area, not mirrored, broken input). On the real bedroom: 20.1 m², walls 2.73 m, squared by 40.7 degrees. API: `roomUrl` in the upload links and `room` / `floorplan` downloads (applied; 25 API tests). App uploads the room before the video when offered. Web: floor plan panel on the scan page. Job image rebuilt 2026-12-07 23:18 (before the floor-plan scan's job started); `input/room.json` uploaded by hand for `1000000000000-945c2282`, so that job should write the first cloud floor plan.
- [ ] 2.2 Splat-derived outline for scans without either.

## 3. Show it

- [ ] 3.1 PARTLY DONE: the web scan page shows `floorplan.svg` (2026-12-07). Still: overlay on the splat's top view; phone Review.
- [ ] 3.2 Writing post: "From a walk to a floor plan" (only once the owner approves publishing their home's layout).
