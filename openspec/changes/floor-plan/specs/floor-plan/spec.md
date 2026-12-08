# Spec Delta (draft)

## ADDED Requirements

### Requirement: A floor plan aligned with the splat
Each finished ARKit scan SHALL have a floor plan, in metres, in the same frame as its splat, from the best source the scan has: RoomPlan, else ARKit planes, else the splat itself.

#### Scenario: LiDAR phone
- **WHEN** a scan was recorded on a phone with LiDAR
- **THEN** its plan shows the walls with lengths, the doors, windows and openings, and the labelled objects, and lines up with the splat's top view

#### Scenario: Phone without LiDAR
- **WHEN** a scan was recorded with ARKit but without LiDAR
- **THEN** its plan shows the walls found from ARKit's planes, with lengths, and says doors and objects were not detected

#### Scenario: No source
- **WHEN** no plan can be made
- **THEN** the scan is still ready, without a plan
