# Tasks

PLANNED. Nothing here is built. Start with 1.1: it is a bug that hides buttons today.

## 1. Review screen scrolls

- [ ] 1.1 Make the Review screen one scroll view with Done pinned below it. Verify on the smallest supported phone (or the simulator at that size) that the last button is reachable and Done stays visible, for a recorded scan and for a cloud-only scan.

## 2. Dark neutral look

- [ ] 2.1 Replace the navy palette in `theme.ts` with the neutral dark tokens in design.md, drop the gradient backdrop from `ScreenView`, and keep the brand blue as an accent. Verify by looking at every screen on a device and checking text contrast.
- [ ] 2.2 Keep the glowing blue gradient on primary buttons and make secondary buttons outlined neutral. Verify that only one button per screen glows, and that disabled buttons do not.
- [ ] 2.3 Restyle cards, chips, the timeline, inputs and the viewer overlays to the new tokens. Verify by screenshots of Menu, Scans, Review, Viewer and Sign in before and after.

## 3. Previews from the cloud job

- [ ] 3.1 Render a preview and thumbnail after training from a held-out view near the middle of the camera path, saved beside the splat; never fail the job over it. Verify with unit tests for view choice and for a failing render, then a real job producing both files.
- [ ] 3.2 Record `hasPreview` in the scan table and status. Verify with a test that a render failure leaves the scan ready with no preview.
- [ ] 3.3 Return `previewUrl` in the status and `thumbUrl` in the list, to the owner only. Verify with API tests including another user's request.
- [ ] 3.4 A script that renders previews for finished scans from their saved splat, without reconstruction. Verify it fills in the two claimed scans.

## 4. Show previews and redraw the artwork

- [ ] 4.1 Review header shows the preview, with the artwork as the fallback. Verify with a scan that has one and one that does not.
- [ ] 4.2 Scan cards show the thumbnail. Verify in the list with mixed scans, and that images are cached on disk.
- [ ] 4.3 Redraw the splat-star artwork for the dark look and use it for empty and loading states. Verify on the empty list and the sign-in screen.

## 5. Specs

- [ ] 5.1 After the above is built and checked on a device, archive this change so `app-appearance` and `scan-preview` join the main specs.
