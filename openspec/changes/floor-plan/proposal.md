# Proposal

## Status

PLANNED, to discuss (owner, 2026-12-07: "the next truly amazing / remarkable thing would be to generate a floor plan from the ARKit integration"). Nothing is built.

## Why

A splat shows what a room looks like; a floor plan says what it is: walls with lengths, doors, windows, the bed, the area. ARKit scans already carry what makes this remarkable rather than a separate feature: the phone's camera path in metres, and a pipeline that fits the splat to that path (`align.py`, about 3 cm on the bedroom scan). A plan captured in the same ARKit world lands on the splat with no extra fitting, so the plan, the splat and the measurements agree.

## What Changes (proposed, in tiers so every scan gets something)

1. **RoomPlan, on phones with LiDAR.** During an ARKit scan, run Apple's RoomPlan on the same `ARSession` (`RoomCaptureSession(arSession:)`). At the end, upload the `CapturedRoom` as `input/room.json` beside `poses.jsonl`: walls, doors, windows and openings with exact sizes and positions, floors, labelled objects (bed, sofa, table...) and room sections ("bedroom"), all in the ARKit world. `RoomCaptureSession.isSupported` is true only with LiDAR.
2. **ARKit planes, on any ARKit phone.** Turn on vertical and horizontal plane detection in the scan's world-tracking configuration and record plane anchors to `input/planes.jsonl`. Vertical planes become wall segments, the floor plane gives the floor height. Rougher than RoomPlan, no doors or furniture.
3. **From the splat, for any scan (also plain videos).** In the pipeline, project the trained Gaussians onto the floor plane (the up axis is known for ARKit scans), find the walls as dense straight lines (a Manhattan-world fit), and close them into a polygon. `dimensions.py` already measures the smallest rectangle about up; this extends it to the real outline.

Outputs: `output/floorplan.json` (walls as segments with lengths, openings, objects, area) and `output/floorplan.svg`, shown on the scan's detail page on the web and on Review on the phone, and overlaid on the splat's top view. A writing post follows: "From a walk to a floor plan".

## Capabilities

### New Capabilities
- `floor-plan`: a measured floor plan for each scan, aligned with its splat.

## Impact

- Phone: `Modules/Camera/ios/ARScanRecorder.swift` (RoomPlan session or plane detection beside recording), upload of the extra file.
- Pipeline: reading `room.json` / `planes.jsonl` into the final frame, a new `floorplan.py`, `summary.json` fields.
- API and web: links and a plan view; phone Review.
