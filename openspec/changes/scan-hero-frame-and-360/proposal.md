# Proposal

## Status

PLANNED, to discuss (owner, 2026-12-07: "write a plan ... so I don't forget"). Nothing is built.

## Why

Every scan's thumbnail and preview is a render of the splat (`preview.py`), downscaled from a held-out view. A splat trained at 960 px for under 15,000 steps is soft, blotchy and full of floaters at the edges, so the library and the Review screen look poor even when the scan is good. The pipeline already has what it needs for a better picture: the original video at full resolution, a sharpness score for every frame, the frames COLMAP placed, and ARKit's up direction. A real frame chosen well looks like a photo of the room, because it is one.

Separately, the owner wants a 360 view of each finished splat: something that shows the whole space at a glance, can be scrubbed in the library, and could be shared.

## What Changes

- **Hero frame.** The job chooses the best real frame of the recording (sharp, well exposed, placed by COLMAP, a wide view, near the middle of the walk), extracts it from the original video at full resolution, turns it upright, and writes `output/preview.jpg` and `output/thumb.jpg` from it. The splat render moves to `output/render.jpg`, which the detail page shows beside the real frame (with the held-out PSNR of that view) as a quality check.
- **360 view.** After training, the job renders a 360 of the splat, chosen by the kind of capture:
  - a room or space scanned from inside (cameras look outward): a 360 photo (equirectangular) from the middle of the walked path, plus a slow pan video;
  - an object scanned from around it (cameras look inward): an orbit video around the object.
  It also writes a small sprite sheet of the same frames so the web library and the phone can scrub the 360 on hover or drag without playing a video.
- Existing scans get both by a backfill that reuses their saved frames, camera positions and splat; no retraining.

## Capabilities

### New Capabilities
- `scan-previews`: the pictures and 360 view each finished scan has.

### Modified Capabilities
- None: the API keeps `previewUrl` and `thumbUrl` (now of the real frame) and adds links.

## Impact

- Pipeline: `frames.py` (keep scores and timestamps), `preview.py` (hero frame, render kept as `render.jpg`), a new `orbit.py`, `run_job.py`.
- API: links to `render.jpg`, the 360 photo, the video and the sprite in the details route.
- Web: the detail page shows real frame vs render and the 360; the library card scrubs the sprite on hover.
- Phone: Review shows the 360; the scan list may scrub the sprite (to decide).
- Cost: a few seconds of extra GPU rendering per scan and a few MB of storage; the backfill is one short job per old scan.
