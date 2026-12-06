# Spec Delta

## Purpose

Let the user look around a finished or draft splat inside the app, without leaving it for a browser, and without downloading it again on every visit.

## ADDED Requirements

### Requirement: View a splat in the app
The app SHALL open a finished or draft splat in a full-screen viewer that renders it natively and lets the user orbit, zoom and move around it.

#### Scenario: Open a ready splat
- **WHEN** the user taps View splat on a ready scan
- **THEN** the viewer opens, downloads the splat if it is not already stored, and shows it

#### Scenario: Gestures
- **WHEN** the viewer is showing a splat
- **THEN** one finger orbits, pinch zooms, two fingers move the view, and a double tap or the Reset view button returns to the starting view

#### Scenario: Idle
- **WHEN** the camera is not moving and the view is not changing
- **THEN** the viewer does no drawing work

### Requirement: Show loading progress and failures
The viewer SHALL show download progress and a preparing state, and SHALL explain a failure and offer to try again.

#### Scenario: Download in progress
- **WHEN** the splat is downloading
- **THEN** the viewer shows the percentage downloaded

#### Scenario: Download fails
- **WHEN** the download or the file read fails, including an expired link
- **THEN** the viewer shows a plain-language message and a Try again action

#### Scenario: Unsupported file
- **WHEN** the file is not a binary Gaussian splat PLY
- **THEN** the viewer reports that the file is not supported and removes it from storage

### Requirement: Keep downloaded splats on the device
The app SHALL keep a downloaded splat in cache storage and SHALL reuse it on later visits, replacing it when the scan's splat has been rebuilt.

#### Scenario: Second visit
- **WHEN** the user opens a splat they have already viewed
- **THEN** it opens without downloading again

#### Scenario: Rebuilt splat
- **WHEN** a scan has been processed again and its splat changed
- **THEN** the new version is downloaded and the older stored versions of that scan are removed

### Requirement: Keep the browser editor available
The review screen SHALL still offer to open a ready splat in the SuperSplat editor and to download the file.

#### Scenario: Ready scan
- **WHEN** a scan is ready
- **THEN** the review screen offers View splat, Open in SuperSplat and Download .ply
