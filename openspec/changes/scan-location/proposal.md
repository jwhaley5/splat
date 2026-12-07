# Proposal

## Why

A scan is a place, but the app only knows when it was made. Knowing where a scan was recorded lets the review screen describe the picture ("Kitchen at 12 Oak Street"), show it on a map, and let the user find scans by place later. It is also the natural caption for the preview image that `dark-theme-and-splat-previews` adds.

## Status

PLANNED. Nothing in this change is built. Captured on 2026-12-06 from the owner: ask for the user's location, use it to describe the picture, and show the address, latitude and longitude on a map.

## What Changes

- The app asks for location permission **while in use**, the first time a scan is started, and explains why in plain words. Declining is fine: scans work as before.
- When a scan starts, the app records one fix (latitude, longitude, accuracy).
- The address is worked out from that fix on the device (reverse geocoding) and saved with the scan as a readable place, for example a street address and town.
- The scan's review screen shows the address and coordinates with a small map pin, and opens the full map on tap.
- The location travels with the scan to the user's cloud library, so other devices show it too.
- The user can remove a scan's location at any time, and can turn location off for new scans.

## Capabilities

### New Capabilities
- `scan-location`: asking permission, recording a place with a scan, describing it, mapping it, syncing it, and removing it.

### Modified Capabilities
- None yet. The preview and appearance changes may later use the address as a caption.

## Impact

- App: a permission string in `Info.plist`, a location read in the native Camera module (or a small new module), a map view (MapKit), fields on the scan row (migration), the review and list screens.
- API and table: new optional fields on a scan (latitude, longitude, accuracy, address), returned only to the owner.
- Privacy: a scan's coordinates are often a home. See design.md.
- Out of scope: tracking the path while recording, geotagging photos, sharing a location with other people, a map of all scans (listed as a follow-up).
