# Spec Delta

## Purpose

Show each scan as a picture of its own finished splat, so scans are recognisable at a glance and the review screen opens with the result.

## ADDED Requirements

### Requirement: Render a preview when a splat is finished
The cloud job SHALL render an image of the finished splat and store a full-size preview and a small thumbnail with it, and SHALL NOT fail the job if the render fails.

#### Scenario: Splat finished
- **WHEN** training finishes and the splat is saved
- **THEN** a preview image and a thumbnail are saved with it and the scan is marked as having a preview

#### Scenario: Render fails
- **WHEN** the preview cannot be rendered
- **THEN** the splat is still saved, the scan is ready, and it is marked as having no preview

### Requirement: Choose a representative view
The preview SHALL be rendered from a camera position the scan was actually filmed from, near the middle of the camera path.

#### Scenario: Preview camera
- **WHEN** the job picks the camera for the preview
- **THEN** it uses a held-out view near the middle of the path, preferring the one that matches the video best

### Requirement: Offer preview links
The service SHALL return time-limited links to a scan's preview in its status and to its thumbnail in the scan list, only to the scan's owner.

#### Scenario: Owner opens a ready scan
- **WHEN** the owner requests a scan that has a preview
- **THEN** the response includes a preview link

#### Scenario: Scan without a preview
- **WHEN** a scan has no preview
- **THEN** the response has no preview link and the request still succeeds

### Requirement: Show the preview in the app
The review screen SHALL open with the scan's preview as its header, and scan cards SHALL show its thumbnail, falling back to the artwork when there is none.

#### Scenario: Preview available
- **WHEN** a scan with a preview is shown
- **THEN** the preview is the header of its review screen and its thumbnail is on its card

#### Scenario: No preview yet
- **WHEN** a scan is processing, failed, or older than previews
- **THEN** the artwork is shown instead

### Requirement: Make previews for earlier scans
The project SHALL provide a way to render previews for scans finished before previews existed, without redoing reconstruction.

#### Scenario: Earlier scan
- **WHEN** the preview job is run for a finished scan with a saved splat
- **THEN** its preview and thumbnail are created and the scan is marked as having a preview
