# Spec Delta

## ADDED Requirements

### Requirement: View a scan's splat in the web client
The web client SHALL show a finished scan's splat in its own page with an embedded, self-hosted viewer, without sending the scan's signed link to another site, and SHALL keep the "Open in SuperSplat" link as the way to edit it.

#### Scenario: Opening a finished scan
- **WHEN** the owner opens a finished scan that has a splat
- **THEN** the splat loads in the page from the scan's signed link, upright, with orbit and fly controls

#### Scenario: Nothing to show
- **WHEN** the scan has no splat yet, or the signed link has expired
- **THEN** the page says so and offers to refresh the link instead of showing an empty viewer
