# Tasks

## 1. The section

- [x] 1.1 DONE 2026-12-07: `/writing` index and `/writing/<slug>` with `PostLayout`; posts registry; header link; route tests. tsc, 32 tests, build, check-ui; screenshots of the production build.
- [x] 1.2 DONE: first post, "Putting a scan into real metres" (Umeyama), maths tested (5 tests), linked from the ARKit alignment figure.

## 2. Next posts

- [x] 2.1 Picked with the owner 2026-12-08: how the phone draws a splat (the viewer), first draft.
- [x] 2.2 DRAFT 2026-12-08: "How a phone draws half a million Gaussians" at `/writing/splat-viewer`. Steps: the PLY's 59 floats and the decode into a covariance (live Gaussian from stored values), EWA projection (a top-view figure comparing the shader's linear projection with 6,000 exactly projected points), the fragment falloff and back-to-front blend (an order figure drawn per pixel by the viewer's maths), the counting sort with a live timing against Array.sort in the reader's browser, spherical harmonics in brief, limits, and the fragment shader verbatim. Maths ported line for line from `SplatCloud.swift` and `SplatRenderer.swift` into `writing/splat.ts`, 9 tests (decode, quaternion turn, drops, ellipse axes, falloff, linear vs exact projection within 5%, sort order, blend order). The cover is 60 made-up Gaussians drawn by the same maths; no picture of a scan. tsc, 48 tests, build, check-ui no hits; headless Chrome on the production build: no horizontal overflow on `/writing`, `/writing/umeyama` and the post at 375, 768, 1280 and 1920 px, no console errors; screenshots read at 375 and 1280 px. Not checked: hover and keyboard by hand, the sort timer's run (button-triggered).
- [x] 2.3 DONE 2026-12-08 (owner's request): every post shows its author, John Whaley (`Post.author`, in `PostMeta` on the index and the post).
- [x] 2.4 DRAFT 2026-12-21: "Hill climbing the training settings" at `/writing/hill-climb`, from the one-room run `smoke-1` (`data/hillclimb-smoke-1.json`, numbers only, scan id replaced). Score and held-out split, the knob table with the winner, the step rule in MathML, score-per-trial chart with crosshair readout and table view, short against full-length slope chart, the tilt and leveling from the cameras, capture, limits. Maths in `writing/hillclimb.ts`, 8 tests. Verification in `openspec/changes/hill-climb/tasks.md` 4.4. Not checked: keyboard by hand.
