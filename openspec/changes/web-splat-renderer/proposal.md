# Proposal

## Why

The web client shows everything the pipeline recorded about a scan, but not the splat itself. To see it the user leaves the site for the SuperSplat editor, which cannot be embedded as a component. The owner wants a ready scan to open in 3D in the page.

The obstacle is size. Every ready scan's `output/scene.ply` is 118–126 MB (measured: `splat_bytes` in `artifacts/scan-results/20261208T011805Z/*/summary.json`, 500k–540k Gaussians). Pulling that into a browser tab is slow on any connection and worse on a phone. The compressed SPZ format is about ten times smaller (roughly 12 MB for these scans) and is read by the open-source web renderers.

## What Changes

- The job writes `output/scene.spz` beside the final PLY, converted from the same splats with Niantic's SPZ library and oriented for a Y-up web scene. The summary records its size and the SPZ version.
- `GET /scans/{id}/details` lists the compressed splat among the scan's files, with the same one-hour signed link as the others.
- A new viewer route `/scans/<id>/view` renders the splat in the page with [Spark](https://sparkjs.dev/) (`@sparkjsdev/spark`, MIT) on three.js and WebGL2: drag to orbit, scroll to zoom, right-drag to pan, a reset that frames the splat, and a visible loading state for the download.
- The splat's detail page's primary action becomes **View in 3D**, with **Open in SuperSplat** kept beside it as the escape hatch and for sharing. A scan without a compressed splat still opens: the viewer loads the PLY.
- The renderer is loaded only on the viewer route, so three.js and Spark stay out of the library and detail pages' bundles.
- Deployed CPU/GPU cost is unchanged: the conversion runs on the GPU instance the job already has, on the final splats only (drafts are not converted).

## Capabilities

### New Capabilities
- `web-splat-renderer`: a ready scan's splat rendered in the page, from the smallest file the scan has.

### Modified Capabilities
- `scan-processing`: the job also writes a compressed splat for the web.

## Impact

- `splat/pipeline/pyproject.toml` (the `spz` dependency, pinned), `splat/pipeline/src/splat_pipeline/train.py` and `run_job.py` (convert, upload, summary fields), and their tests.
- `splat/api/handler.py` and its tests: one more entry in `DOWNLOADS`; the response shape does not change.
- `web/package.json` (`three`, `@sparkjsdev/spark`, `@types/three` if needed), `web/src/routes/` (`scans.$id.tsx` becomes a layout, `scans.$id.index.tsx` the current page, `scans.$id.view.tsx` new), a new `web/src/scans/viewer/` module, `web/src/scans/ScanDetail.tsx`, `web/src/scans/types.ts`, `web/src/scans/detail.ts`.
- No Terraform change: the job's role already writes the output prefix and the scan bucket already allows cross-origin `GET`.
- Existing scans keep working: the viewer falls back to the PLY, and converting them again is a separate re-run, not required for this change.
- Out of scope: hosting the web client (a later change), editing or measuring in the viewer, WebXR, the phone, and any change to the phone's viewer.
