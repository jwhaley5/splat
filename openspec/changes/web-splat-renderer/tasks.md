# Tasks

PROPOSED (2026-12-13). Owner chose Spark with an SPZ copy of each splat. Hosting the web client stays a separate change; the viewer is reachable on localhost until then.

## 1. Compressed splat

- [ ] 1.1 SPIKE, before wiring anything: build the `spz` Python binding, convert one real scan's `scene.ply` to `scene.spz`, and load the result in a throwaway Spark page. Check that Spark 2.4 reads the version the binding writes (SPZ 4 vs 3) and that the splat stands upright the same way as in the phone's viewer and SuperSplat. Record the version and coordinate pair chosen in this task. Verify: the converted file renders in Spark, and orientation matches side by side.
- [ ] 1.2 Add the pinned `spz` dependency to the pipeline's `train` extra (linux only), regenerate `uv.lock`, and add the toolchain the binding needs to `splat/pipeline/Dockerfile` if it is not already there. Write `output/scene.spz` after the final PLY in `train.py`, upload it in `run_job.py`, and record `splat_spz_bytes` and `spz_version` in `summary.json`. Make only the compressed step optional: if it fails, the scan still becomes ready and the status says the web copy is missing. Drafts are not converted. Verify with unit tests that the files are written and uploaded, the summary fields are present, and a conversion error does not fail the job.
- [ ] 1.3 Rebuild the job image and run one real scan end to end. Verify `output/scene.ply` and `output/scene.spz` both exist, the compressed size is about a tenth of the PLY (118–126 MB becomes roughly 12 MB), and the job's total time grows by seconds, not minutes.

## 2. API

- [ ] 2.1 Add `("splat-compressed", "output/scene.spz")` to `DOWNLOADS` in `splat/api/handler.py`. Verify with API tests: a scan with the compressed file lists it with a signed link and a readable file name; an older scan omits it; the owner check and the other files are unchanged.
- [ ] 2.2 Plan and apply the Lambda update (expect 0 to add, 1 to change, 0 to destroy, since no route changes). Verify `GET /scans/<id>/details` from the web client returns the new file for the scan run in 1.3.

## 3. Web viewer

- [ ] 3.1 Add `three` and `@sparkjsdev/spark`, pinned exactly, and confirm the license in `web/package.json`'s notes if the project keeps any. Verify `npm install` and a build that still leaves three and Spark out of the entry bundle (dynamic import only).
- [ ] 3.2 Split `scans.$id.tsx` into a layout (id check in `beforeLoad`, shared gate, `<Outlet />`), move the existing page to `scans.$id.index.tsx`, and add `scans.$id.view.tsx` for `/scans/<id>/view`. A scan with no splat says there is nothing to show there. Verify the generated route tree, that `/scans/<id>` still renders the detail page, that `/scans/<id>/view` does not render the detail page, and that a bad id is not found in both, with unit tests on the address.
- [ ] 3.3 Add `splatSource(files)` (compressed splat before PLY, null when neither) and a loader hook that fetches the signed link with progress and retries once with fresh details on a 403. Verify with unit tests on the source choice, the retry, and the states (loading, ready, error, nothing).
- [ ] 3.4 Build the scene: `WebGLRenderer` with `antialias: false`, `SparkRenderer`, a perspective camera framed on the splat, `OrbitControls`, pixel ratio capped at 2, the loop paused while the tab is hidden, and disposal of splat, controls, renderer and GPU context on unmount. Verify by hand: orbit, zoom, pan, reset, Back, then a second scan opens without the first's memory.
- [ ] 3.5 Make View in 3D the detail page's primary action for a ready scan with a splat, keep Open in SuperSplat beside it, and add the `splat-compressed` kind and its label to `web/src/scans/types.ts` and `detail.ts`. Verify with a build and a screenshot of the detail header.
- [ ] 3.6 Cover the failure states: no WebGL2, a failed download, and a renderer error each show the reason plus the SuperSplat link. Verify by forcing each state in development.

## 4. Check it for real

- [ ] 4.1 `npm test`, `npx tsc --noEmit`, `npm run build`, and `sh .claude/skills/web-ui/scripts/check-ui.sh`. Verify all pass and the entry bundle's size is unchanged from before the change.
- [ ] 4.2 If headless Chrome's SwiftShader can run WebGL2, load the production build's viewer route against a real scan and check with `readPixels` that the canvas is not the background colour. Otherwise record that only by-eye checks were possible.
- [ ] 4.3 Open a compressed scan and an older PLY-only scan on a desktop browser and on an iPhone, signed in with Google. Verify both render, the compressed one downloads far less, orbit and zoom work on touch, and Back returns to the detail page.
- [ ] 4.4 Leave the viewer open past an hour, then reload the page. Verify the expired link is refreshed once and the splat renders.

## 5. Follow-up

- [ ] 5.1 Hosting the web client (its own change) so the viewer is reachable outside localhost.
- [ ] 5.2 Converting existing scans: offer a re-run that writes the compressed copy without retraining, or leave them on the PLY fallback.
- [ ] 5.3 Evaluate SOG or Spark's `.rad` streaming if a scan outgrows the single-file load, and revisit the load budget on older iPhones.
