# Spec Delta

## ADDED Requirements

### Requirement: Scan details from the service
The scan service SHALL return, for a scan the signed-in user owns, its listed fields, its processing status with the stage timeline, the pipeline's summary when the job wrote one, and the downloadable files that exist, each with its size and a link that saves under a readable file name. It SHALL NOT return work files or draft splats.

#### Scenario: Finished ARKit scan
- **WHEN** the owner asks for the details of a ready scan recorded with ARKit
- **THEN** the response holds the summary and links to the recording, the poses, the splat and the preview

#### Scenario: Scan still processing
- **WHEN** the owner asks for the details of a scan whose job is running
- **THEN** the response holds the status with the stages so far, no summary, and a link to the recording

#### Scenario: Another user's scan
- **WHEN** a user asks for the details of a scan they do not own
- **THEN** the service answers not found

### Requirement: Scan detail page on the web
The web client SHALL open a scan's detail page from its card in the library, at an address of its own, and SHALL show what the pipeline recorded about the scan: state and stage timeline, quality, camera, room size, training and settings, with each quality figure explained, and the downloads.

#### Scenario: Open and return
- **WHEN** the user selects a scan in the library, then goes back
- **THEN** the detail page opens at `/scans/<id>`, and Back returns to the library

#### Scenario: Reload on the detail page
- **WHEN** the user reloads `/scans/<id>` while signed in
- **THEN** the same scan's details show again

#### Scenario: Older scan without some figures
- **WHEN** the scan was processed before the pipeline recorded a figure
- **THEN** the page shows that figure as not recorded rather than as zero

#### Scenario: Download the recording
- **WHEN** the user chooses to download the recording
- **THEN** the browser saves the original video under the scan's name

### Requirement: Open a ready splat in the SuperSplat editor
The scan detail page SHALL offer, once a scan is ready and the splat exists, a link that opens the scan's splat in the SuperSplat editor in a new tab. The editor SHALL load the file from the scan's signed object link, so the splat does not pass through the web client.

#### Scenario: Ready scan
- **WHEN** the user opens the details of a ready scan that has `output/scene.ply`
- **THEN** the page shows Open in SuperSplat, and choosing it opens the editor loading that scan's splat under the scan's readable file name

#### Scenario: Scan without a splat
- **WHEN** the scan is still processing or failed, or its splat is missing
- **THEN** the page does not offer Open in SuperSplat

#### Scenario: Link left open
- **WHEN** the page's links are older than the hour the signed links last
- **THEN** reloading the page fetches fresh links, as the downloads require too
