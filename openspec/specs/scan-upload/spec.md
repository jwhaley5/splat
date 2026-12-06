# scan-upload Specification

## Purpose

Send each finished scan to the cloud automatically and safely, so processing can start without the user doing anything and without the app holding cloud credentials.

## Requirements

### Requirement: Upload finished scans automatically
The app SHALL start uploading a scan as soon as its recording is saved successfully, and SHALL upload the scan's pose file, when one exists, before its video.

#### Scenario: Recording finishes
- **WHEN** a recording is finalized and saved
- **THEN** the app begins uploading it without further user action and marks the scan as uploading

#### Scenario: Scan without poses
- **WHEN** a finished scan has no pose file
- **THEN** the app uploads only the video

### Requirement: Use time-limited upload links
The app SHALL obtain upload links from the scan service and SHALL NOT embed or request long-lived cloud storage credentials.

#### Scenario: Request upload links
- **WHEN** the app starts an upload
- **THEN** it asks the scan service for links that expire after a fixed time and sends the files directly to storage using them

#### Scenario: Unauthorized request
- **WHEN** a request to the scan service lacks the correct shared key
- **THEN** the service rejects it and issues no links

### Requirement: Trigger processing from the video upload
The system SHALL start processing a scan when its video finishes uploading and not before.

#### Scenario: Video upload completes
- **WHEN** a scan's video object is created in storage
- **THEN** exactly one processing job is submitted for that scan, receiving its storage location

#### Scenario: Pose file uploaded alone
- **WHEN** only the pose file has been uploaded
- **THEN** no processing job is started

### Requirement: Report upload failures and allow retry
The app SHALL record an upload failure with a reason and let the user retry it.

#### Scenario: Upload fails
- **WHEN** an upload cannot be completed
- **THEN** the scan is marked as upload failed with a message and a retry action is offered on its review screen

#### Scenario: Interrupted app
- **WHEN** the app is closed during an upload
- **THEN** the scan is not left showing as uploading with no way to retry

### Requirement: Validate scan identifiers
The scan service SHALL accept only identifiers of letters, digits and hyphens up to a fixed length, so identifiers cannot address other storage paths.

#### Scenario: Unsafe identifier
- **WHEN** a request uses an identifier containing a path separator or other disallowed characters
- **THEN** the service rejects it
