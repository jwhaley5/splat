# Photo capture

## Purpose

Capture, browse, and share local reference photos in the Splat Studio iOS prototype.

## Requirements

### Requirement: Capture still photos
The iOS app SHALL provide a rear-camera preview, request camera permission, and save captured JPEG photos in its Documents `Captures` directory. Photos SHALL be taken from the capture screen's Photo mode.

#### Scenario: Save a photo
- **WHEN** the user takes a photo with the camera ready
- **THEN** the app saves it with a unique filename and reports the outcome

#### Scenario: Permission denied
- **WHEN** camera access is denied
- **THEN** the app displays a message explaining that access must be enabled

#### Scenario: Switch between photo and scan
- **WHEN** the user switches between Photo and Scan on the capture screen
- **THEN** the preview restarts for that mode and the shutter button takes a photo or records a scan accordingly

### Requirement: Browse and share photos
The app SHALL provide a photo gallery with thumbnails and an option to open each available photo in the platform preview and share it.

#### Scenario: Photo library
- **WHEN** the user opens Your photos
- **THEN** the app displays available saved photos and allows additional photos to be revealed

### Requirement: Index saved photos locally
The app SHALL index discovered photo filenames in a local SQLite database without overwriting existing photo records.

#### Scenario: Database unavailable
- **WHEN** the photo database cannot be synchronized
- **THEN** the app reports the error and attempts to list the available files directly

### Requirement: Represent unknown spatial data accurately
The app SHALL NOT label photos as pose-tracked or claim a spatial map without recorded or reconstructed positional data.

#### Scenario: Basic photo capture
- **WHEN** a user captures a photo with the current camera
- **THEN** the app does not report a 3D camera position or a reconstructed object map
