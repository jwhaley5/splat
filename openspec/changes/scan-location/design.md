# Design

## Context

Scans are recorded by the native Camera module and stored in SQLite (`scans`), then registered in the cloud by `POST /scans/{id}/upload`, which stores a name, date and duration. See proposal.md.

## Goals / Non-Goals

**Goals:**
- Location is optional, explained, and removable.
- The address is readable without the user typing it.
- Coordinates are shown only to the scan's owner.

**Non-Goals:**
- Continuous tracking, background location, or any location use outside starting a scan.
- Sharing a place with other users.

## Decisions

**"While in use" permission, asked at first scan.** One fix at the moment the user taps record, not before and not in the background. This needs `NSLocationWhenInUseUsageDescription` and no background mode. Asking at first scan, with the reason, is better than asking at launch.

**A single fix with its accuracy.** Take one `CLLocationManager` reading (`requestLocation`) with a short timeout. Store latitude, longitude and horizontal accuracy, and treat a poor or missing fix as "no location" rather than guessing. A scan never waits on it: the recording starts at once and the location is attached when it arrives.

**Reverse geocode on the device.** `CLGeocoder` turns the fix into a placemark (street, town, region, country) and the app saves a short display string with the raw numbers. If geocoding fails or is offline, the coordinates are kept and the address is filled in later. Alternative: geocode in the cloud; rejected because it sends a user's location to another service and adds cost for something the phone does for free.

**Map with MapKit.** A small map snapshot with a pin on the review screen, and a full map on tap. No third-party map and no API key. The snapshot is generated on the device, so nothing about the place is sent to a tile service beyond what MapKit already does.

**Stored on the scan, synced as plain fields.** New nullable columns on the local scan, and optional fields on the cloud row (`latitude`, `longitude`, `accuracyM`, `address`). The upload call sends them; a rename-style update call lets the user remove them. The list response includes them for the owner only, and they are never in links or logs.

**Privacy is the main risk, so it is visible and reversible.** A scan of someone's home carries their home address. The review screen shows exactly what is saved and has "Remove location". Removing it deletes it locally and in the cloud. A setting turns location off for new scans. Coordinates are never put in a splat file name, a share-sheet file, a preview image's metadata, or an error message.

**Precision choice.** Default to full precision on the owner's own screens, because that is what a map needs. If scans are ever shared, round coordinates before leaving the owner's account; that is out of scope here.

## Risks / Trade-offs

[A location fix is wrong or slow indoors] → store the accuracy, show it, and let the user remove it; never block recording.

[Users decline permission] → everything else works; the review screen shows no place and offers a way to add one later.

[Location leaks through exports] → strip it from anything shared: the exported `.ply`, previews, logs.

[Reverse geocoding is rate limited by the system] → geocode once per scan, cache the result, retry later on failure.

## Open Questions

- Whether to let the user type or correct an address.
- Whether a map of all scans belongs in this change or the next.
