# Spec Delta

## Purpose

Record where a scan was made, with the user's permission, so the scan can be described by its address, shown on a map, and found again by place.

## ADDED Requirements

### Requirement: Ask for location only when needed
The app SHALL ask for location permission only while in use, at the first scan, with a plain explanation, and SHALL work normally if it is declined.

#### Scenario: First scan
- **WHEN** the user starts a scan for the first time
- **THEN** the app explains why it wants the location and asks for permission while in use

#### Scenario: Declined
- **WHEN** the user declines
- **THEN** the scan records as usual with no location, and the app does not ask again on every scan

### Requirement: Record one fix when a scan starts
The app SHALL record one latitude, longitude and accuracy when a scan starts, and SHALL NOT delay or fail the recording if no fix arrives.

#### Scenario: Fix arrives
- **WHEN** a location is available shortly after the scan starts
- **THEN** it is saved with the scan, with its accuracy

#### Scenario: No fix
- **WHEN** no usable fix arrives in a short time
- **THEN** the scan is saved without a location and the recording is unaffected

### Requirement: Describe the place
The app SHALL turn a scan's coordinates into a readable address on the device and save it with the scan.

#### Scenario: Address found
- **WHEN** a scan has coordinates and the address lookup succeeds
- **THEN** the review screen shows the address with the coordinates

#### Scenario: Lookup fails
- **WHEN** the lookup fails or the device is offline
- **THEN** the coordinates are kept and the address is looked up again later

### Requirement: Show the place on a map
The review screen SHALL show a scan's location as a pin on a small map, and open a full map when tapped.

#### Scenario: Scan with a location
- **WHEN** a scan has a location
- **THEN** its review screen shows the address, the latitude and longitude, and a map with a pin

#### Scenario: Scan without a location
- **WHEN** a scan has none
- **THEN** no map is shown

### Requirement: Keep the location with the scan across devices
The location SHALL be saved with the scan in the user's cloud library and shown on other devices signed in to that account, and SHALL be visible only to the scan's owner.

#### Scenario: Second device
- **WHEN** the user opens a scan on another device
- **THEN** its address and map show there

#### Scenario: Another user
- **WHEN** a different signed-in user requests that scan
- **THEN** the service reveals nothing about it

### Requirement: Let the user remove a location
The user SHALL be able to remove a scan's location, which SHALL delete it on the device and in the cloud, and to turn location off for new scans.

#### Scenario: Remove
- **WHEN** the user removes a scan's location
- **THEN** the address, coordinates and map disappear from every device after the next refresh

#### Scenario: Location off
- **WHEN** location is turned off in settings
- **THEN** new scans record no location and no permission prompt appears

### Requirement: Keep coordinates out of shared files
Coordinates and addresses SHALL NOT appear in a saved splat file, a preview image, a file name, a log or an error message.

#### Scenario: Save a splat
- **WHEN** the user saves a splat through the share sheet
- **THEN** the file name and its metadata contain no location
