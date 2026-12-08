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
- Should RoomPlan's coaching UI show during a splat scan, or run silently with our own guidance?
- How should the plan be drawn: architectural (walls, door swings, dimensions) or overlaid on the splat's top view, or both?
