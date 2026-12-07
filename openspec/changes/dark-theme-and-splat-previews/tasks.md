# Tasks

IN PROGRESS. 1.1 and 1.2 are done (Review only; Scans and Photos not yet moved). Groups 2 to 5 are planned.

## 1. Review screen scrolls

- [x] 1.1 Make the Review screen one scroll view with Done pinned below it. Verify on the smallest supported phone (or the simulator at that size) that the last button is reachable and Done stays visible, for a recorded scan and for a cloud-only scan. DONE: the name field is a fixed header above the scrolling body, so the keyboard never covers it; while the keyboard is up the pinned button reads "Done editing" and closes it. Confirmed on a device by the owner (2026-12-06).
- [x] 1.2 Shared layout kit so every screen handles overflow and the keyboard the same way: native `KeyboardInset` view in `Modules/AppUI` (adapted from t3code, MIT; the last child rides the keyboard, the first scroll view gains the covered height as inset and closes the keyboard on drag, and Return closes it from single-line fields, working around margelo/nitro-ui#1240) and `src/components/ScrollPage.tsx` (header, scrolling body, pinned footer). Review uses it. Verify on a device after a native rebuild: the footer follows the keyboard's animation and interactive dismissal, Return closes the keyboard in the name field, dragging the body closes it, and nothing jumps when it closes. CONFIRMED on the owner's phone (2026-12-06): keyboard behaviour is good. Move Scans and Photos onto it once Review is confirmed.

## 2. Dark neutral look

- [ ] 2.1 BUILT 2026-12-06, not yet seen on a device: black background, near-black surfaces, hairline borders, off-white text, gradient backdrop removed, viewer clear colour black. Replace the navy palette in `theme.ts` with the neutral dark tokens in design.md, drop the gradient backdrop from `ScreenView`, and keep the brand blue as an accent. Verify by looking at every screen on a device and checking text contrast.
- [ ] 2.2 Keep the glowing blue gradient on primary buttons and make secondary buttons outlined neutral. Verify that only one button per screen glows, and that disabled buttons do not.
- [ ] 2.3 Restyle cards, chips, the timeline, inputs and the viewer overlays to the new tokens. Verify by screenshots of Menu, Scans, Review, Viewer and Sign in before and after.

## 3. Previews from the cloud job

- [x] 3.1 DONE and deployed 2026-12-06: `preview.py` renders a held-out view at 1080 wide (candidates from the middle half of the recording; the worse-matching half dropped as floater-heavy; the widest of the rest by median visible depth; turned upright for ARKit-aligned scans) with the training renderer (degree-3 colour), writes `preview.jpg` and a 320-wide `thumb.jpg` with OpenCV, and never raises; tests cover the view choice, scaling, JPEG writing and a failing render. Render a preview and thumbnail after training from a held-out view near the middle of the camera path, saved beside the splat; never fail the job over it. Verify with unit tests for view choice and for a failing render, then a real job producing both files.
- [x] 3.2 DONE and deployed: the job uploads both pictures and sets `hasPreview` in status.json and the scan table only when the upload worked. Record `hasPreview` in the scan table and status. Verify with a test that a render failure leaves the scan ready with no preview.
- [x] 3.3 DONE and deployed (Lambda via terraform apply), API test passes (links only when `hasPreview`, never to another user). Return `previewUrl` in the status and `thumbUrl` in the list, to the owner only. Verify with API tests including another user's request.
- [x] 3.4 DONE as a job mode, run for all three of the owner's scans (job image rebuilt in CodeBuild); thumbnails checked by eye in artifacts/previews: `PREVIEW_ONLY=1` downloads the saved dataset and `scene.ply` (`train.load_ply`), renders, uploads and sets only `hasPreview`. A script that renders previews for finished scans from their saved splat, without reconstruction. Verify it fills in the two claimed scans.

## 4. Show previews and redraw the artwork

- [ ] 4.0 Opening page shows a live splat instead of the flat artwork (owner's choice, 2026-12-06): `SplatShowcase.swift` generates about 27,000 Gaussians in code (spiral galaxy, rainbow ring, three orbs, dust) with colours shifted per launch; the Menu shows it in a `SplatView` with `autoRotate`, which spins at 30 fps only while on screen and nobody is touching it. Landscape and swipe-back blocking are now opt-in view options (`opensInLandscape`, `disablesBackSwipe`), set by the viewer screen only. BUILT (iOS build clean), NOT YET RUN ON A DEVICE. Check the look, frame rate, battery and that covering the Menu stops the spin.

- [x] 4.1 DONE 2026-12-07 (cbcd0ad): the preview is an edge-to-edge hero at the top of Review, tapping opens the viewer, details in one box below; owner: "looks good", rest of the page still needs polish. Review header shows the preview, with the artwork as the fallback. Verify with a scan that has one and one that does not.
- [ ] 4.2 CODE DONE, deployed (thumbnails exist for every processed scan). On the phone the log shows "Error -17102 decompressing image" per picture although the Review preview decodes fine through the same code; a temporary [thumb] log (3877b73) is in place to tell which images fail. migration 0006 saves `thumb_url` with the cloud list; `ScanThumbnail` downloads it once per scan version (shared in memory) and shows it 96x72 with the logo as fallback. Not on disk yet. Scan cards show the thumbnail. Verify in the list with mixed scans, and that images are cached on disk.
- [ ] 4.3 Redraw the splat-star artwork for the dark look and use it for empty and loading states. Verify on the empty list and the sign-in screen.

## 5. Specs

- [ ] 5.1 After the above is built and checked on a device, archive this change so `app-appearance` and `scan-preview` join the main specs.
