# Spec Delta

## ADDED Requirements

### Requirement: Choose the ultra-wide lens for the plain camera
When the device has an ultra-wide back camera, the capture screen SHALL offer a 1x / 0.5x choice whenever the plain camera is in use, meaning photos and Camera-source scans.

#### Scenario: Plain camera
- **WHEN** the capture screen shows Photo mode or a Camera-source scan on a device with an ultra-wide camera
- **THEN** it offers 1x and 0.5x and uses the chosen lens for what is captured

#### Scenario: ARKit scan
- **WHEN** the capture screen is in an ARKit scan
- **THEN** the lens choice is not offered, because ARKit cannot use the ultra-wide camera

#### Scenario: Device without ultra-wide
- **WHEN** the device has no back ultra-wide camera
- **THEN** no lens choice is shown

#### Scenario: Busy
- **WHEN** a recording is in progress or a photo is being taken
- **THEN** the lens cannot be changed

### Requirement: Name scans by lens
A Camera-source scan recorded with the ultra-wide lens SHALL have 0.5x in its default name.

#### Scenario: Ultra-wide scan
- **WHEN** a Camera-source scan is recorded at 0.5x
- **THEN** its default name ends with (0.5x)

### Requirement: Record without video stabilization
Camera-source recordings SHALL turn video stabilization off, so every frame has the same lens geometry.

#### Scenario: Camera-source recording
- **WHEN** a Camera-source scan is recorded
- **THEN** video stabilization is off for the recording
