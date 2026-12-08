# Tasks

PLANNED (2026-12-07). Discuss the open questions in design.md with the owner before starting.

## 1. Hero frame

- [ ] 1.0 `frames.py` / the dataset should save each kept frame's time (`frame_times`): the hero frame needs it, and on 2026-12-07 recovering it for a post meant re-sampling the whole video and matching frames by pixels.

- [ ] 1.1 `frames.py` keeps every candidate's timestamp and sharpness; `preview.py` scores placed frames (sharpness, exposure, width of view, position, ARKit tracking) and picks one. Verify with unit tests on the score and on recorded frame sets.
- [ ] 1.2 Re-extract the chosen frame from the original video at full resolution, tone-mapped and upright; write `preview.jpg`, `thumb.jpg` and the render as `render.jpg` with its PSNR in `summary.json`. Verify on a real ARKit scan and a real Camera scan, by eye against today's previews.
- [ ] 1.3 API and web: link `render.jpg`; the detail page shows real frame vs render. Verify with API tests and a browser check.

## 2. 360 view

- [ ] 2.1 `orbit.py`: tell inside-out from object captures by camera directions; unit tests on synthetic camera rings both ways.
- [ ] 2.2 Render the cube map and stitch an equirectangular JPEG with GPano metadata; the pan or orbit MP4; the sprite. Verify on a real room scan and an object scan; time and size per scan.
- [ ] 2.3 API, web (detail page 360 viewer; library card scrubs the sprite) and phone (Review). Verify in a browser and on the phone.

## 3. Old scans

- [ ] 3.1 Backfill job from `work/dataset.tar`, the saved splat and the video. Verify on three old scans, then run for all (owner's OK; GPU cost per scan noted first).
