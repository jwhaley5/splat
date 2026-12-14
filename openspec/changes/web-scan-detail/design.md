# Design

## Context

`GET /scans/{id}` returns `status.json` plus presigned links to the splat and preview; the phone reads it while a job runs, so its shape stays. `summary.json` (written by `run_job.py` at the end of a job) is not served at all. A scan's files live under `scans/<id>/`: `input/scan.mov`, `input/poses.jsonl` (ARKit scans), `input/lens.json` (Camera scans), `output/scene.ply`, `output/preview.jpg`, `output/thumb.jpg`, `output/summary.json`, `status.json`. Older scans lack some of these, and scans from before the timeline have no `stages`. The web client has no router; `App.tsx` reads `window.location.pathname` for the sign-in callback. See proposal.md.

## Goals / Non-Goals

**Goals:**
- Every number the pipeline records about a scan visible on one page, with what it means.
- Downloads of the original recording and the outputs.
- A response shape that runs (change 3) and revisions (change 2) extend without breaking.

**Non-Goals:**
- A 3D viewer, uploads, re-runs, editing anything but the name (already on the phone).

## Decisions

**A new route instead of growing `GET /scans/{id}`.** The phone polls that route every few seconds while a job runs; adding a `summary.json` read and several `HEAD`s to each poll costs time on every request for data the phone does not show. The detail route is read once per page view.

**Response shape.**

```json
{
  "scan":    { ...the list's summary fields... },
  "status":  { ...status.json as GET /scans/{id} returns it... },
  "summary": { ...summary.json, or null... },
  "files":   [ { "kind": "video", "name": "scan.mov", "bytes": 483393536, "updatedAt": "...", "url": "..." } ]
}
```

`summary` is passed through as the pipeline wrote it (non-finite numbers become null, as for `status.json`), so a new pipeline field reaches the page without an API change. The web client types the fields it shows and ignores the rest. Change 3 adds `runs: [{ id, params, status, summary, files }]` with the current top-level fields standing for the scan's original run; change 2 adds `revisions`.

**Files from a fixed list, not a bucket listing.** The API checks a known set of keys with `HEAD` (recording, poses, lens report, splat, preview) and returns the ones that exist. Listing the prefix would also return `work/` intermediates and draft splats, which are not for download. Five `HEAD`s run in a thread pool so the route stays well under a second.

**Downloads save under a readable name.** Each link is presigned with `ResponseContentDisposition: attachment; filename="<scan name>-scan.mov"` (name reduced to safe characters, falling back to the id), so the browser saves instead of playing a 460 MB video in the tab. The links last an hour, like the thumbnails; the page fetches the details again when it is opened.

**Routing without a router library.** Two screens (library, detail) and the callback do not need `react-router`. A small hook reads `location.pathname`, `navigate()` calls `history.pushState` and the hook listens to `popstate`, so Back works. Vite's dev server already serves `index.html` for unknown paths; the later hosting change must do the same.

**Training curve as an inline SVG chart.** The curve has at most a few dozen points. A chart library is a large dependency for one line chart; an SVG with PSNR (left axis) and loss is about 100 lines. Built following the `dataviz` skill.

**Explanations next to numbers.** Each quality figure carries one line saying what good looks like (for example reprojection error under 1 px, ARKit alignment within a few centimetres), from the thresholds the pipeline and the phone already use (`PARTIAL_SCAN_RATIO`, `MIN_REGISTERED_RATIO`).

**A ready splat opens in SuperSplat, not in the page.** The editor link is the same one the phone builds (`scan-review` and `splat/scripts/view-splat.sh`): `https://superspl.at/editor?load=<signed object link>&filename=<name>.ply`. It encodes `load` twice because SuperSplat decodes it twice; a single decode would turn the signed link's `%2B` back into `+`, which S3 reads as a space and rejects. The scan bucket already allows cross-origin `GET`, so the editor fetches the file straight from S3 and the splat never passes through the web client.

## Risks / Trade-offs

- [Older scans lack fields] -> every section is optional; a missing value shows as "Not recorded", not as zero.
- [A presigned link with a Content-Disposition override must be signed with that parameter] -> covered by an API test that the link carries `response-content-disposition`.
- [The new route is behind the same JWT authorizer and owner check] -> a test that another user gets 404.
