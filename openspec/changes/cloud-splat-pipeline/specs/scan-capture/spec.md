# Spec Delta

## ADDED Requirements

### Requirement: Choose how a scan is recorded
The app SHALL let the user choose between ARKit and the plain camera for a scan, remember the choice, and hide the choice while a scan is recording.

#### Scenario: Switch source
- **WHEN** the user selects the other source while not recording
- **THEN** the preview restarts using that source

#### Scenario: Recording in progress
- **WHEN** a scan is recording or being saved
- **THEN** the source and mode switches are not shown

### Requirement: Record camera poses with ARKit
When a scan is recorded with ARKit, the app SHALL save a pose file beside the video holding, for each frame, its time, camera-to-world matrix, lens settings and tracking state.

#### Scenario: ARKit scan
- **WHEN** an ARKit scan finishes
- **THEN** a pose file with one line per recorded frame exists next to the recording

#### Scenario: Camera-source scan
- **WHEN** a scan is recorded with the plain camera
- **THEN** no pose file is created

### Requirement: Warn about degraded tracking
While recording with ARKit, the app SHALL show a short hint when tracking is limited, such as moving too fast.

#### Scenario: Moving too fast
- **WHEN** ARKit reports excessive motion
- **THEN** the app shows a hint to move slower

## MODIFIED Requirements

### Requirement: Do not claim unmeasured tracking
The app SHALL NOT claim scan coverage, tracked pose, or reconstruction success without measuring it.

#### Scenario: Basic video-only capture
- **WHEN** the user records a scan with the plain camera
- **THEN** the app does not label the scan as pose-tracked or display a measured coverage map

#### Scenario: ARKit capture
- **WHEN** the user records a scan with ARKit
- **THEN** the app may report ARKit's tracking state but does not claim coverage or reconstruction success until measured
