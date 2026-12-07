# Design

## Context

See proposal.md. Colours live in `SplatStudio/src/theme.ts` (a navy palette and a brand gradient) and most screens sit on `ScreenView`, which paints a navy gradient. Buttons get their glow from a blue `boxShadow` on the primary variant. The Review screen puts everything in one fixed-height rounded card with `overflow: hidden`, which is what clips it.

## Goals / Non-Goals

**Goals:**
- Most screens read as dark neutral, with blue only where it means something: primary actions, selection, progress.
- Every screen is usable at the smallest supported phone size.
- A scan's picture is of that scan.

**Non-Goals:**
- A light mode or a theme switch.
- Animated or live 3D previews in lists.

## Decisions

**Neutral near-black, not navy.** Backgrounds near `#0B0B0E`, surfaces a step lighter (`#15161B`, `#1D1F26`), hairline borders, off-white text. The blue palette stays as the accent and for the glowing primary button (gradient plus a soft blue shadow). Secondary buttons become outlined neutral so the one glowing button on a screen is the main action. These are starting values to tune on a device. Alternative: keep the navy and darken it; rejected because the request is a chat-app feel, which is neutral.

**One scroll container per screen that can overflow.** Review becomes a `ScrollView` whose content starts with the preview, instead of a fixed card with the content inside. The Done button stays pinned below. Alternative: shrink the content; rejected because it fails on small phones and with Dynamic Type.

**The cloud job renders the preview.** After training it renders one view of the final splat with gsplat, which the job image already contains, and saves `output/preview.jpg` (about 1080 wide) and `output/thumb.jpg` (about 320 wide). The camera is a held-out training view near the middle of the camera path, so it looks the way the scan was filmed and cannot be a bad viewpoint inside a wall. The same render also gives a PSNR for free. Reasons over rendering on the phone: it exists on every device before the 130 MB splat is downloaded, it is the same everywhere, and a cloud-only scan needs it before anyone opens the viewer. Alternative: snapshot the Metal view the first time a splat is opened; kept as a possible fallback only, because it needs the file downloaded and is not consistent between devices.

**Previews are linked, not embedded.** The scan table records whether a preview exists; the API adds time-limited links to the status (`previewUrl`) and to the list (`thumbUrl`), the same way it already links the splat. Images are small, so the app can cache them on disk by scan and version like splats.

**Existing scans get a preview by re-running only the render.** The dataset cache and the saved splat let a small job produce previews for scans from before this change.

## Risks / Trade-offs

[A preview from a held-out view can show floaters or a hole] → pick the view with the best held-out score among a few near the middle of the path, and fall back to the artwork if the render fails; the job never fails because of the preview.

[Darker neutral loses some of the brand] → keep the blue glow on the primary action, the blue accent and the splat-star art in empty states.

[A scroll view inside the navigator hides the pinned Done button on short screens] → keep Done outside the scroll view.

[Neutral values chosen without trying them] → tune on a device with the existing screens first, then fix the values in `theme.ts` once.

## Open Questions

- Whether the scan list should show the thumbnail in place of the tile art, or beside it.
- Whether the viewer should open at the same camera as the preview.
