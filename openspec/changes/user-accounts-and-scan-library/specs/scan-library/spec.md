# Spec Delta

## Purpose

Make each scan belong to the person who uploaded it, so the same sign-in on any device shows the same scans and lets the owner view, name and save their splats, while no one else can.

## ADDED Requirements

### Requirement: Scans belong to their uploader
The system SHALL record the signed-in user as the owner of every scan at upload, and SHALL allow only the owner to read, list, rename or get links for it.

#### Scenario: Owner reads a scan
- **WHEN** the owner requests their scan's status or links
- **THEN** the service returns them

#### Scenario: Another user asks for the scan
- **WHEN** a different signed-in user requests that scan by its identifier
- **THEN** the service answers as if the scan does not exist and issues no links

#### Scenario: Identifier already owned
- **WHEN** a user uploads using a scan identifier that another user already owns
- **THEN** the service refuses and issues no upload links

### Requirement: List a user's scans from the cloud
The service SHALL list the signed-in user's scans, newest first, with name, date, duration, cloud state and room size, and the app SHALL show them on any device signed in to that account.

#### Scenario: Second device
- **WHEN** the user signs in on a device that never recorded their scans
- **THEN** their uploaded scans appear in the scan list with their cloud state

#### Scenario: Nothing uploaded
- **WHEN** a user has no uploaded scans
- **THEN** the list is empty and the list request succeeds

#### Scenario: Offline
- **WHEN** the list cannot be fetched
- **THEN** the app shows the scans already on the device and the last list it fetched, and says it could not refresh

### Requirement: Distinguish scans recorded here from scans recorded elsewhere
The app SHALL show a scan recorded on this device with its recording and a scan recorded on another device as a cloud scan, and SHALL show a scan once when both apply.

#### Scenario: Cloud-only scan
- **WHEN** a scan exists in the cloud but not on this device
- **THEN** its card is marked as stored in the cloud and opening it offers viewing and saving the splat, and does not offer playing a recording

#### Scenario: Recorded and uploaded here
- **WHEN** a scan on this device has also been uploaded
- **THEN** it appears once, with its recording and its cloud state

#### Scenario: Not yet uploaded
- **WHEN** a scan on this device has not been uploaded
- **THEN** it appears in the list and can be uploaded from its review screen

### Requirement: Sync renames
The app SHALL send a scan's new name to the service when the user renames it, and SHALL show the latest name on every device.

#### Scenario: Rename on one device
- **WHEN** the user renames an uploaded scan on one device
- **THEN** another device shows the new name after its next refresh

#### Scenario: Rename fails
- **WHEN** the service cannot be reached during a rename
- **THEN** the name is kept on the device and the app says it has not synced

### Requirement: Save a splat to the device
The viewer SHALL let the user save the finished splat as a `.ply` file named after the scan through the system share sheet.

#### Scenario: Save to Files
- **WHEN** the user taps Save in the viewer after the splat has loaded
- **THEN** the share sheet opens with the splat file so it can be saved to Files or sent to another app

#### Scenario: Splat not loaded yet
- **WHEN** the splat is still downloading
- **THEN** the Save action is not offered

### Requirement: Claim scans from before accounts
The project SHALL provide a one-time way to assign scans uploaded before accounts existed to a chosen account.

#### Scenario: Claim existing scans
- **WHEN** the claim script runs for an account
- **THEN** every ownerless scan found in storage is assigned to that account and appears in its list, and nothing is overwritten if it already has an owner
