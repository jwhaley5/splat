# Spec Delta

## ADDED Requirements

### Requirement: Open a ready splat in the page
The web client SHALL open a scan's splat in the page at an address of its own, `/scans/<id>/view`, for a signed-in user who owns the scan, and SHALL let the user orbit, zoom and pan around it without leaving the site. The splat SHALL be rendered from the scan's own file, not from a third-party viewer.

#### Scenario: Open from the detail page
- **WHEN** the user chooses View in 3D on a ready scan's detail page
- **THEN** the viewer opens at `/scans/<id>/view` and shows the scan's splat

#### Scenario: Reload the viewer
- **WHEN** the user reloads `/scans/<id>/view` while signed in
- **THEN** the same scan's splat loads again

#### Scenario: Another user's scan
- **WHEN** a signed-in user opens the viewer for a scan they do not own, or for an id that does not exist
- **THEN** the page shows not found, as the detail page does

### Requirement: Load the smallest copy the scan has
The viewer SHALL load the scan's compressed splat when it has one and SHALL fall back to the PLY for scans processed before the compressed copy existed. It SHALL NOT offer the viewer for a scan with no splat.

#### Scenario: Compressed copy present
- **WHEN** the scan's files include a compressed splat
- **THEN** the viewer downloads and renders that file, not the PLY

#### Scenario: Older scan
- **WHEN** the scan has only the PLY
- **THEN** the viewer renders the PLY

#### Scenario: No splat
- **WHEN** the scan is still processing, failed, or has no splat file
- **THEN** the page does not offer View in 3D, and an address opened directly says there is nothing to show

### Requirement: Report loading and failure honestly
The viewer SHALL show that the splat is downloading, with progress when the size is known, and SHALL explain a failure in plain language instead of leaving an empty canvas.

#### Scenario: Downloading
- **WHEN** the splat is being fetched
- **THEN** the page shows a progress state until rendering starts

#### Scenario: Link expired
- **WHEN** the signed link is rejected because it has expired
- **THEN** the viewer fetches the scan's details once more and retries with a fresh link before reporting a failure

#### Scenario: Cannot render
- **WHEN** the browser has no WebGL2, the download fails, or the renderer reports an error
- **THEN** the page shows the reason and a link that opens the same scan in the SuperSplat editor

### Requirement: Release the scene when leaving
The viewer SHALL stop its render loop and free the splat, controls and GPU context when the user leaves the page.

#### Scenario: Back to the scan
- **WHEN** the user goes back to the scan's detail page and opens another splat
- **THEN** the first scene no longer consumes GPU memory or runs a render loop
