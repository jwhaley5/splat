# Tasks

PLANNED. Nothing here is built.

## 1. Permission and fix

- [ ] 1.1 Add the while-in-use usage string and ask at the first scan with an explanation; remember a decline. Verify on a device: first scan asks once, decline still records, and a second scan does not ask again.
- [ ] 1.2 Read one fix with its accuracy when a scan starts, with a timeout, without delaying recording. Verify with a scan indoors and one with location off, and that recording starts at once in both.

## 2. Address and storage

- [ ] 2.1 Reverse geocode on the device and save a display address, retrying later on failure. Verify with a real scan, and with airplane mode on (coordinates kept, address filled in afterwards).
- [ ] 2.2 Migration for nullable location columns on `scans`, and optional fields on the cloud row, returned only to the owner and removable. Verify with migration and API tests, including another user's request.

## 3. Show it

- [ ] 3.1 Review screen shows the address and coordinates with a small MapKit map and pin, opening a full map on tap. Verify on a scan with a location and one without.
- [ ] 3.2 Appears on a second device through the cloud library. Verify by signing in on the simulator.

## 4. Privacy

- [ ] 4.1 "Remove location" on the review screen and a setting to turn location off. Verify the location is gone on both devices after a refresh, and that new scans record none when it is off.
- [ ] 4.2 Confirm coordinates are absent from the shared `.ply` name and metadata, preview images, logs and error messages. Verify by inspecting each.

## 5. Specs

- [ ] 5.1 After it is built and checked on a device, archive this change.
