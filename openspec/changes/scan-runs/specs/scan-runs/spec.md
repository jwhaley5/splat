# Spec Delta (draft)

## ADDED Requirements

### Requirement: Runs with chosen settings
The owner SHALL be able to process a scan again with chosen settings; each attempt SHALL be a run with its own outputs, and the original result SHALL be kept as run 0.

#### Scenario: ARKit versus plain on one recording
- **WHEN** the owner reprocesses an ARKit scan with ARKit poses ignored
- **THEN** a new run is made without the poses, and the scan's page compares it with run 0

### Requirement: Upload any video from the browser
The owner SHALL be able to upload a video from the web and have it processed as a scan, with the same choice of settings.

#### Scenario: A video from another camera
- **WHEN** the owner uploads an MP4 recorded with another camera
- **THEN** it appears in the library as a plain-video scan and is processed like one recorded in the app
