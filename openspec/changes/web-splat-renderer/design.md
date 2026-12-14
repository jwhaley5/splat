# Design

## Context

`GET /scans/{id}/details` already returns, for an owner's scan, the status, the pipeline's summary, and a fixed list of files with one-hour signed links (`splat/api/handler.py` `DOWNLOADS`). The web client's detail page already finds the `splat` file and builds a SuperSplat link from it (`web/src/scans/supersplat.ts`).

The pipeline trains with gsplat and writes a binary PLY with 59 floats per Gaussian (`train.py` `write_ply`). Five real scans are 118–126 MB. The job runs on a Spot GPU instance with the reconstructed splats in memory, so a conversion there costs a few seconds and no new infrastructure.

Alternatives considered for the renderer:

- **three.js r186's built-in `GaussianSplat`** needs `WebGPURenderer`, which three.js still marks experimental, and has no level of detail. Browser support is still uneven.
- **SuperSplat Viewer** (PlayCanvas) is a standalone MIT app, not a component; it can only be embedded as an iframe or self-hosted separately. The existing Open in SuperSplat link already covers the "no code" path.
- **mkkellogg/GaussianSplats3D** is no longer maintained; its author recommends Spark.
- **Spark** (`@sparkjsdev/spark`, MIT, World Labs) is a three.js renderer on WebGL2, reads PLY and SPZ, and budgets splats per frame, which is what an iPhone needs.

## Goals / Non-Goals

**Goals**

- Open a ready scan's splat in the page in one click, on a phone and a desktop.
- Load roughly ten times less data than the PLY where the scan has a compressed copy.
- Keep the page usable when WebGL2, the network or an expired link fails.

**Non-Goals**

- Hosting the web client (separate change); the viewer is reachable on localhost until then.
- Editing, cropping, measuring or annotations.
- WebXR, AR, or a shared/public scene.
- Converting existing scans; they open from the PLY.

## Decisions

**Spark on three.js, pinned exactly.** `@sparkjsdev/spark` and `three` are pinned like the rest of the web client's dependencies. The viewer imports both lazily inside the route component (`await import("three")`, `await import("@sparkjsdev/spark")`), so the libraries are fetched only when someone opens a splat and stay out of the library and detail pages' bundles. No React three.js wrapper: one canvas and one render loop do not need one.

**A dedicated route, not a canvas in the detail page.** `/scans/<id>/view` gives the scene the whole window, an address that can be reloaded and shared, and a place to dispose the GPU context when the user leaves. The detail page links to it from the primary action, and keeps **Open in SuperSplat** as a secondary link. `scans.$id.tsx` becomes a small layout that keeps the id check in `beforeLoad` and renders `<Outlet />`; the existing page moves to `scans.$id.index.tsx`, and the viewer is `scans.$id.view.tsx`. Both children stay behind the same signed-in gate.

**The job writes SPZ, not the browser.** `output/scene.spz` is written after `write_ply` from the same in-memory splats, then uploaded next to the PLY; the draft export is left as PLY only. `summary.json` gains `splat_spz_bytes` and `spz_version` (and the conversion time, like the other stages), so the page can show the size and the pipeline can be checked later.

The conversion uses Niantic's `spz` Python bindings (`nianticlabs/spz`), pinned to a commit, in the job's `train` extra. The binding builds from source with nanobind, so `splat/pipeline/Dockerfile` needs a C++ toolchain and CMake in the image, and `uv.lock` must be regenerated. Two things are verified before wiring it in:

1. **Spark reads what the binding writes.** SPZ 4 (the default from the current library) is only readable by recent readers; one published test of Spark 2.3.1 failed an SPZ 4 file. If Spark 2.4 cannot read it, write SPZ 3 with `PackOptions`, or pin the binding to its v3 writer.
2. **Orientation.** A gsplat PLY is right-handed, Y-down, Z-forward (RDF); three.js and Spark expect Y-up (RUB). The binding converts coordinate systems on load and save (`UnpackOptions(to_coord=...)`, `PackOptions(from_coord=...)`). Pick the pair that renders the scan upright, checked against the same scan in the phone's viewer and in SuperSplat, rather than adding a rotation in the web client that hides a wrong conversion.

If the binding cannot be built in the CUDA job image, the fallback is PlayCanvas's `splat-transform` in a build step, but the Python path is preferred: no Node in the job image, and the conversion stays next to the splats it converts.

**No new API field.** The compressed splat is one more entry in `DOWNLOADS` (`("splat-compressed", "output/scene.spz")`), so `GET /scans/{id}/details` returns it with the same `kind`/`name`/`bytes`/`url` shape and no new route or response branch. Existence is decided by the same `HEAD` as the other files, so older scans simply lack the entry. The detail page's Downloads panel shows it, labelled as the smaller file, which is also useful for sharing. The web types gain `"splat-compressed"` in `FileKind` and a `FILE_LABELS` entry.

**Choose the smallest file at load time.** A pure helper, `splatSource(files)`, returns the `splat-compressed` file when present, else `splat`, else `null`. The viewer tells Spark the format from the file name (`spz` or `ply`). Unit tests cover the preference and the empty case.

**Load into memory with progress, then hand the bytes to Spark.** The viewer `fetch`es the signed URL, reports `Content-Length` progress, and constructs the splat from the bytes. This gives one download instead of Spark's own fetch plus ours, and a progress bar that is honest. If Spark's constructor does not accept bytes, pass the URL and show an indeterminate state instead; verify while implementing.

**Frame and release.** The camera is placed from the splat's bounding box (Spark/three.js bounds if available; otherwise the summary's room dimensions, then a fixed radius), with `OrbitControls` for orbit, zoom and pan, and a reset that re-frames. The renderer is created with `antialias: false` (Spark's recommendation; WebGL anti-aliasing costs splat performance), its pixel ratio capped at 2, and its loop paused while the tab is hidden. On unmount, stop the loop, dispose the splat, controls and renderer, and force the context loss so the GPU memory is freed before a second scan is opened.

**Fail visibly, with the way out.** No WebGL2, a failed fetch, a 403 from an expired link (retry once with fresh details), or a Spark error each show a message plus the SuperSplat link for the same scan. The page never shows an empty canvas.

## Risks / Trade-offs

- [iPhone memory at 500k Gaussians] -> the compressed file is small, but the decoded GPU buffers are not. Measure first-open on an iPhone; Spark's per-frame splat budget is the mitigation, and the SuperSplat link is the fallback if a device cannot hold it.
- [Spark is a young, fast-moving library] -> pin the exact version; an upgrade is its own change with a real scan checked at 375 px and 1440 px.
- [SPZ version compatibility] -> verify Spark reads the produced file on a real scan before adding the step to the job's happy path; prefer the version both readers accept.
- [Orientation mismatches the phone or SuperSplat] -> check one scan side by side before the API field is wired; fix the conversion, not the viewer.
- [Headless WebGL is hard to test] -> unit-test the pure parts (source choice, labels, load state machine); verify the canvas by hand and, if Chrome's SwiftShader works, with a readPixels check on the production build.
- [Presigned links last an hour] -> the route fetches details on mount, and retries once on a 403 before showing the failure state.
- [The viewer is local-only until hosting lands] -> acceptable; the detail page keeps the SuperSplat link, which works today from any deployment.
