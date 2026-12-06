# Spec Delta

## MODIFIED Requirements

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
