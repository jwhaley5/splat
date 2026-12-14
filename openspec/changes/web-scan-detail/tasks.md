# Tasks

IN PROGRESS (2026-12-07). Changes 2 and 3 of the owner's sequence are `scan-revisions` and `scan-runs`. Applied to development; the owner checked the page in a browser ("a decent start"). Open: visual polish. Depends on `web-scan-library` (local web client).

## 1. API

- [x] 1.1 DONE: 23 API tests pass (3 new). `GET /scans/{id}/details` in `handler.py`: owner check, status as `GET /scans/{id}` builds it, `summary.json` passed through, files from the fixed list with size and attachment links. Verify with API tests: ready ARKit scan, running scan, missing summary, another user's scan, link carries `response-content-disposition`.
- [x] 1.2 DONE: plan was 1 to add (the route), 1 to change (the Lambda), 0 to destroy. Terraform: add the route. Verify with a plan that adds one route and updates the Lambda only.
- [x] 1.3 APPLIED 2026-12-07 (1 added, 1 changed, 0 destroyed). Unauthenticated call 401, preflight from localhost:5173 allowed, Lambda invoked as the owner of `1000000000000-3e112c8b` returned 200 with 44 summary fields and 4 files; the video link answers 206 with `Content-Disposition: attachment; filename="ARKit-capture-slower-bedroom-scan.mov"`. Browser check is 3.1. Apply (owner's OK). Verify `GET /scans/<id>/details` for a real scan from the web client.

## 2. Web client

- [x] 2.1 DONE (unit tests). Path routing hook (`/` and `/scans/<id>`), cards link to the detail page. Verify with unit tests on path parsing; Back and reload by hand.
- [x] 2.2 DONE: `tsc`, 22 vitest tests and `npm run build` pass. Detail page: preview, state and timeline, quality with explanations, camera, room, training, settings, downloads; missing figures as not recorded. Verify with unit tests on the formatting of each section and `npm run build`.
- [x] 2.3 DONE: seen by the owner on real scans. Training curve chart (inline SVG, `dataviz` skill). Verify with a build and by eye on a real scan.
- [x] 2.4 DONE 2026-12-13: `web/src/scans/supersplat.ts` builds `https://superspl.at/editor?load=<signed splat link>&filename=<scan name>.ply`, encoding `load` twice because SuperSplat decodes it twice (one decode would turn the signature's `%2B` back into `+`, which S3 reads as a space). A ready scan's page shows it as **Open in SuperSplat**, in a new tab; scans without a splat do not. No infrastructure change: the scan bucket already allows cross-origin `GET`, so the editor fetches the file straight from S3. Verify with 2 vitest tests (editor address, filename, one decode leaves the signed link intact), `tsc --noEmit`, `npm test` (50 tests) and `npm run build`. Not deployed; not opened against the real editor yet.

## 3. Check it for real

- [ ] 3.1 PARTLY DONE 2026-12-07: the owner opened real scans and found it works; which scan kinds and downloads they tried is not recorded. Open a ready ARKit scan, a ready Camera scan, a failed scan and an older scan; download the recording and the splat.

## 4. Follow-up

- [x] 4.1 DONE 2026-12-07 for density (owner screenshots: tiles, packed columns, short charts, no overflow); the wider polish of controls on both apps continues in `shared-design-system` 4.x.
- [x] 4.2 DONE 2026-12-07: `/writing/umeyama` ("Putting a scan into real metres"), an interactive write-up of the ARKit alignment fit (rebuilt from the owner's whiteboard page with daisyUI and MathML, no CDN or fonts); the owner chose a blog/writing framing over teaching, with the pipeline's real `umeyama()` and the bedroom scan's numbers; the ARKit alignment figure links to it ("How this works") and the header has "Writing". Maths: 5 vitest tests. Screenshots of the production build at 1440 px and in a 375 px frame.
