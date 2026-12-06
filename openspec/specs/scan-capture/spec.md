# scan-capture Specification

## Purpose

Allow a user to capture and manage silent video recordings of a subject for later 3D reconstruction.

## Requirements

### Requirement: Start a scan recording
The app SHALL let the user start a new scan from a rear-camera preview and provide guidance to move slowly while keeping the subject in view.

#### Scenario: Recording starts
- **WHEN** the user starts a scan with camera access granted
- **THEN** the app starts a new recording and visibly indicates that recording is in progress

#### Scenario: Camera permission is denied
- **WHEN** the user opens the scan camera without camera permission
- **THEN** the app explains that camera access is needed and does not claim that recording has started

### Requirement: Record silent video
The app SHALL capture video without audio or a microphone permission request.

#### Scenario: Silent scan
- **WHEN** the user completes a scan
- **THEN** its saved recording contains no audio track

### Requirement: Show recording progress
The app SHALL display elapsed time while recording and distinguish recording from saving.

#### Scenario: User finishes a recording
- **WHEN** the user selects Finish scan
- **THEN** the app shows a saving state until the recording has been finalized

### Requirement: Prevent overlapping recordings
The app SHALL prevent a second recording from starting while a scan is recording or being finalized.

#### Scenario: Start is requested while recording
- **WHEN** another start is requested before the current scan is finalized
- **THEN** the app does not create a second recording

### Requirement: Persist completed scans
The app SHALL persist a scan's identity, name, creation time, status, recording location, and duration across app restarts.

#### Scenario: Completed recording survives restart
- **WHEN** a user finishes a scan and the recording is saved successfully
- **THEN** the scan appears as complete in the library after the app restarts

#### Scenario: Scan naming
- **WHEN** a user creates a scan
- **THEN** the app assigns a default name and lets the user name the scan

### Requirement: Review and share scans
The app SHALL provide a scan library that displays each scan's name, date, duration, and status and lets the user open or share an available completed recording.

#### Scenario: Open and share a completed recording
- **WHEN** the user selects an available completed scan
- **THEN** the app opens the recording for review and provides the platform's share action

#### Scenario: Recording file is missing
- **WHEN** a scan's saved recording is missing
- **THEN** the library reports it unavailable and does not present it as a playable completed recording

### Requirement: Handle incomplete recordings
The app SHALL distinguish failed or interrupted scans from successfully finalized recordings and preserve successfully saved content.

#### Scenario: Recording or save fails
- **WHEN** recording or file finalization fails, including because storage is unavailable
- **THEN** the app reports the failure and does not mark the scan complete

#### Scenario: App restarts during recording or save
- **WHEN** the app restarts with a scan left unfinished
- **THEN** it shows an incomplete or interrupted state and does not report a completed recording unless finalization was confirmed

### Requirement: Preserve existing photo capture
The app SHALL retain existing photos and photo-library records when scan recording is added.

#### Scenario: Existing photo library after upgrade
- **WHEN** the updated app opens an existing photo database
- **THEN** previously saved photos remain available in the photo library

### Requirement: Do not claim unmeasured tracking
The app SHALL NOT claim scan coverage, tracked pose, or reconstruction success without measuring it.

#### Scenario: Basic video-only capture
- **WHEN** the user records a scan with the plain camera
- **THEN** the app does not label the scan as pose-tracked or display a measured coverage map

#### Scenario: ARKit capture
- **WHEN** the user records a scan with ARKit
- **THEN** the app may report ARKit's tracking state but does not claim coverage or reconstruction success until measured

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
