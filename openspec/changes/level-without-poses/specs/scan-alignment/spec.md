# Spec Delta

## MODIFIED Requirements

### Requirement: Work without poses
The job SHALL produce a splat for a scan that has no pose file, without real-world scale, and SHALL stand it upright from the cameras' own orientations when they agree on a direction for down.

#### Scenario: Damaged pose file
- **WHEN** the pose file has truncated or malformed lines, or alignment fails for any reason
- **THEN** unreadable lines are skipped and the splat is still produced, unaligned if the remaining poses cannot be trusted

#### Scenario: Camera-mode scan
- **WHEN** a scan was recorded without ARKit
- **THEN** processing completes and the summary does not claim real-world scale

#### Scenario: Upright without poses
- **WHEN** a scan is not aligned to ARKit and its cameras agree on which way is down
- **THEN** the reconstruction is rotated, without scaling, so its up direction is along negative Y, and the summary records that it was leveled from the cameras and by how many degrees

#### Scenario: Cameras disagree
- **WHEN** too few cameras are placed or they disagree about which way is down
- **THEN** the reconstruction keeps COLMAP's orientation and the summary says it was not leveled
