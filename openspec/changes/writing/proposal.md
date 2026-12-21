# Proposal

## Status

IN PROGRESS (2026-12-07). The section and its first post are built; the rest is a backlog of post topics.

## Why

The owner wants parts of Splat Studio written up as technical demos of how things work, kept as writing (a blog of engineering write-ups in the first person) rather than as lessons for someone else. The first came from the owner's whiteboard page on Umeyama's method, which the pipeline uses to put every ARKit scan into real metres.

## What Changes

- `/writing` in the web client lists posts, newest first, with title, one-line summary, date, reading time and tags; `/writing/<slug>` shows a post. Both are open without signing in. The header links to it.
- Each post is built from the code the pipeline runs and the numbers real scans produced: its maths in a tested TypeScript module, its plots in inline SVG, its equations in MathML. Nothing is loaded from other sites; no new dependencies.
- Figures on a scan's page link to the post that explains them (the ARKit alignment links to the first post).

## Owner's rules for posts (2026-12-07)

- Visuals: rendered figures from real data and a rendered cover per post (built); app screenshots later. Real numbers and camera paths may be used (drawn as SVG); photos, frames or renders of a scan only from scans the owner approves one by one. A floor plan of the owner's home is not published without their approval.
- Written as the builder's own engineering write-ups, not lessons.
- About Gaussian splatting and the capture-to-splat pipeline, not app plumbing (2026-12-08). A draft on the web client was dropped because most of it explained Cognito sign-in, which is only how this app happens to do auth.

## Backlog (post topics, in the owner's suggested order)

1. **What a Gaussian splat is**: drag, stretch and turn a few 2D Gaussians and watch them blend front to back into an image (`train.py` render; about 515k Gaussians in a scan).
2. **Training, live**: fit a handful of 2D Gaussians to a small image in the browser, with splitting, the Gaussian cap and early stopping (`train.py`, `schedule.py`; the real PSNR curve). Check first that it runs fast enough without WebGPU.
3. **From video to camera positions**: matching features across two views, triangulating a point, and reprojection error (`colmap.py`; 94k points, 0.89 px, 238 of 240 frames placed).
4. **The journey of one scan**: one real scan from upload to splat, each stage's time and numbers, linking to the deep dives (`status.json`, `summary.json`). Doubles as the hub.
5. **Picking sharp frames**: variance of the Laplacian and the sharpest frame per time window (`frames.py`; 2,331 candidates to 240).
6. **Focal length and field of view**: why COLMAP's 1.2 x width guess fails on the 0.5x lens, and the ARKit prior (`lens.py`; 1,008 px prior, 1,022 px found).
7. **Measuring the room**: the smallest rectangle at any turn about up, and height along up (`dimensions.py`; 4.48 x 4.19 x 2.77 m).
8. **What 23.4 dB means**: PSNR, SSIM and why held-out frames are the honest test (`train.py` evaluate, `dataset.py` split_holdout).
9. **Colour that changes with angle**: spherical harmonics, degree 0 to 3 (`rgb_to_sh`).
10. **From a walk to a floor plan**: RoomPlan on the shared ARSession and the plan in the splat's frame (`floor-plan`; needs the owner's approval to show their layout).
11. ~~**Signing in without a secret**: the PKCE flow and refresh rotation in the web client.~~ Dropped 2026-12-08: auth is plumbing, not splatting (see the rules above).
12. **Hill climbing the training settings**: why a public splat has more detail than ours, a search over `TrainConfig` scored on held-out PSNR and SSIM, and whether the gain held at full length (`search.py`, `hillclimb.py`; data from the run's export). Planned in `openspec/changes/hill-climb/`; written after the run, in the style of the existing posts.

Done: **Putting a scan into real metres** (Umeyama's fit, `align.py`), 2026-12-07. **Hill climbing the training settings** (item 12, from the one-room run `smoke-1`, plus the tilt fix in `level-without-poses`), 2026-12-21. Drafted: **How a phone draws half a million Gaussians** (the viewer, `SplatStudio/Modules/SplatView/ios`), 2026-12-08; it covers part of item 1 and touches item 9.

## Capabilities

### New Capabilities
- `writing`: engineering write-ups on the web client.

## Impact

- `web/src/writing/` (registry, layout, index, posts, shared plot kit and maths), `web/src/route.ts`, `web/src/App.tsx`, `web/src/scans/detail.ts`, `web/src/ui/parts.tsx` (a figure can link to a post), `web/src/styles.css` (MathML spacing).
