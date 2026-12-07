# Spec Delta

## Purpose

A NitroUI view, published as `nitro-ui-splat`, that any app can use to show a Gaussian splat natively on iOS.

## ADDED Requirements

### Requirement: Show a splat from a link or a file
The package SHALL load a binary PLY Gaussian splat from an HTTPS link or a local file, report progress, readiness and failure to JS, and render it with Metal.

#### Scenario: Load from a link
- **WHEN** an app calls `load` with an HTTPS link and a cache key
- **THEN** the view downloads the file once, reports downloading progress, then loading, then ready with the Gaussian count

#### Scenario: Load from a file
- **WHEN** an app calls `load` with a local file URL
- **THEN** the view reads it without downloading and reports ready

#### Scenario: Unsupported file
- **WHEN** the file is not a binary PLY in the 3D Gaussian Splatting layout
- **THEN** the view reports failed with a readable message

### Requirement: Camera gestures
The view SHALL orbit with one finger, pan, pinch toward the fingers and twist with two or more, all at once, without jumping when fingers are added or lifted, and SHALL coast to a stop after a flick.

#### Scenario: Add a finger mid-gesture
- **WHEN** a second finger touches down while one finger is orbiting
- **THEN** the camera continues smoothly into pan, pinch and twist with no jump

### Requirement: Configurable for different scenes and apps
The view SHALL let an app set the background colour, the scene's up axis, the starting camera, whether it opens in landscape, and whether it turns off the navigation stack's swipe-back while shown, with neutral defaults (no orientation change, swipe-back left alone).

#### Scenario: Default options
- **WHEN** an app shows the view without setting options
- **THEN** the orientation and the stack's swipe-back are unchanged

### Requirement: Published and listed
The package SHALL be public on GitHub under the owner's account with the MIT licence, on npm as `nitro-ui-splat`, and listed in the NitroUI directory.

#### Scenario: Install in a NitroUI app
- **WHEN** a developer installs `nitro-ui-splat` and rebuilds
- **THEN** the example in the README shows a splat with no further native setup
