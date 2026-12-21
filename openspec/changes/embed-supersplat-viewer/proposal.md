# Proposal

## Status

FUTURE PLAN, not scheduled (owner, 2026-12-21). Recorded so the idea is not lost. Nothing is built.

## Why

Today a scan's splat is seen in the web client only by leaving for the SuperSplat editor ("Open in SuperSplat", `web/src/scans/supersplat.ts`). `web-splat-renderer` planned an in-page viewer on Spark because "the SuperSplat editor cannot be embedded as a component". That is true of the editor, but the player that draws every scene page on superspl.at is a separate, embeddable project: the SuperSplat Viewer, open source (MIT) at github.com/playcanvas/supersplat-viewer and on npm as `@playcanvas/supersplat-viewer`. The owner wants to try embedding it, because it is the viewer people already compare our splats with (the hill-climb post's reference scene is shown in it), and its camera controls, settings and annotations come for free.

## What to try

- Embed the SuperSplat Viewer on a scan's page (or a `/scans/<id>/view` route) pointed at the scan's signed splat link. The scan bucket already allows cross-origin `GET` from any origin, which the presigned SuperSplat link relies on today.
- Three ways it can be embedded, per PlayCanvas's docs: an iframe; a single self-contained HTML file; or the npm package (`createViewer({ container, settings })` from `@playcanvas/supersplat-viewer/viewer`, with `playcanvas` as a peer dependency). Sources found on 2026-12-21 disagree on the npm API, so read the current README before choosing.
- Prefer self-hosting (the npm package or the single-file export) over an iframe to superspl.at, so a signed S3 link is never sent to another site (the `/writing` rule: nothing loaded from other sites) and the page keeps working if superspl.at changes.
- Use the viewer's settings document for the starting camera and the up axis. Scans aligned to ARKit, and since `level-without-poses` scans without poses, have up along -Y; check that the viewer opens them upright without the -20 degree hand turn needed in the editor.

## Questions to answer first

- Spark or SuperSplat Viewer? Compare bundle size (three.js + Spark against the PlayCanvas engine), PLY load time for a 86-126 MB splat, SPZ or SOG support (SuperSplat favours its own compressed SOG format; `web-splat-renderer` plans SPZ), and phone performance. One renderer, not both.
- Adding `@playcanvas/supersplat-viewer` and `playcanvas` is a new dependency and needs the owner's OK (web UI rules).
- Licence and credit for the bundled viewer (MIT).

## Out of scope

- Publishing scans to superspl.at.
- Editing in the page; the editor link stays as the escape hatch.
- The phone, which has its own viewer.

## Impact (if adopted)

- `web/package.json`, a viewer module under `web/src/scans/`, `web/src/scans/ScanDetail.tsx`; possibly the job if a SOG file is wanted beside the PLY.
- Supersedes or amends the renderer choice in `openspec/changes/web-splat-renderer/`.
