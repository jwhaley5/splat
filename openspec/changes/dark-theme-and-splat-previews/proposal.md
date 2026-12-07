# Proposal

## Why

The app is navy and gradient on every screen, and the one screen that holds the most (Review) is clipped, so its buttons cannot be reached. The artwork is the same generic blob for every scan, although each finished scan is itself a picture worth showing. The owner wants a darker, calmer app in the style of a chat app, keeping the glowing blue buttons that already look good, and wants each scan to show a picture of its own splat.

## Status

PLANNED. Nothing in this change is built. Captured on 2026-12-06 from the owner's feedback while looking at the Review screen on a phone.

## What Changes

- **Darker look.** A near-black, neutral background and quiet dark surfaces on most screens, like a chat app. The blue stays as an accent, and the primary buttons keep their glowing blue gradient. The navy gradient backdrop goes.
- **Review scrolls.** The Review screen scrolls as a whole so every button and the timeline can be reached on any phone, with the header picture above the scrolling content.
- **A picture of each splat.** When the cloud job finishes it renders a preview image of the splat. The Review screen uses it as its header, and scan cards use a small version. Until a preview exists (or for scans from before this change) the current artwork shows.
- **Better artwork.** The generic star is kept for empty and loading states only, and redrawn to suit the darker look.

## Capabilities

### New Capabilities
- `app-appearance`: the dark look, the glowing primary button, and long screens scrolling.
- `scan-preview`: a preview image produced by the cloud job and shown in the app.

### Modified Capabilities
- `scan-cloud-status`: the review screen scrolls, and leads with the scan's preview.

## Impact

- App: `src/theme.ts`, `ScreenView`, `Button`, cards, chips, the Review, Scans, Menu, SignIn and Viewer screens, `StageTimeline`, brand art.
- Cloud job: a render step after training (gsplat is already in the image), a new output file, a field in the scan table and the status.
- API: preview links in the status and the list.
- Out of scope: a light theme, per-scan 3D thumbnails that rotate, rendering previews on the phone, Android.
