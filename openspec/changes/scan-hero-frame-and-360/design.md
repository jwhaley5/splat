# Design (draft, to discuss)

## Context

`frames.py` samples the video densely and keeps the sharpest frame of each time window (Laplacian variance), at `train_max_side` (960) for training. `preview.py` picks up to seven held-out views across the middle half of the recording, renders each, keeps the widest whose render matches its real frame at least as well as the median, turns it upright with ARKit's up (`upright_turns`), and writes `preview.jpg` (1080 wide) and `thumb.jpg` (320 wide). `summary.json` records the up axis and whether the scale is metric. See proposal.md.

## Decisions (proposed)

**Hero frame score.** Over the frames COLMAP placed: sharpness (already computed) x exposure (penalise clipped highlights and crushed shadows, from a histogram) x width of view (median depth of the points it sees, already in `preview.py`) x position (prefer the middle half of the walk, where coverage is best) x no ARKit tracking warning at that moment (from `poses.jsonl` when present). Take the best; ties go to the frame nearest the middle.

**Full resolution from the original video.** The training frames are downscaled; the hero frame is re-extracted with ffmpeg at its timestamp from `input/scan.mov`, so the preview is as sharp as the phone recorded. HDR (HLG) video is tone-mapped to SDR the same way frames are today.

**Keep the render, but as a check, not the face of the scan.** `render.jpg` is the splat from the hero frame's camera; side by side with the real frame it shows how faithful the splat is, and its PSNR goes in `summary.json`.

**Which 360.** The cameras' viewing directions tell the two cases apart: if they point away from the centre of the camera path, it is a space scanned from inside; if they converge on a point, it is an object. Inside: render a cube map (six 90 degree views) from the centre of the path at eye height and stitch an equirectangular 360 photo (4096 x 2048), plus a 6 s pan video. Object: an orbit at the cameras' average distance and height, 6 s, looping. Up comes from ARKit for aligned scans; otherwise from the cameras' average up vector.

**Formats.** 360 photo as JPEG with the GPano metadata so photo apps and viewers treat it as 360. Video as H.264 MP4, 1280 wide, about 2 MB. Sprite: 36 frames of 320 px in one JPEG, for scrubbing in lists without a video decoder.

**Backfill.** A preview-only job (as `preview_only` does today for renders) reads `work/dataset.tar`, the saved splat and the video, and writes the hero frame, render and 360 for scans processed before this change.

## Open Questions (for the discussion)

- Should the phone pick a hero frame on the device as soon as recording stops, so even scans not yet uploaded have a real picture? It knows ARKit tracking quality and sharpness live.
- Floaters will show in a 360 more than in one frame. Crop the splat to the region the cameras actually saw before rendering, or prune low-opacity Gaussians?
- Does the phone show the 360 as a video, as a drag-to-turn sprite, or open the viewer at that camera?
- Is a 360 photo of a room useful outside the app (sharing to a 360 viewer), or only inside it?
- Should the owner be able to choose a different hero frame on the detail page?
