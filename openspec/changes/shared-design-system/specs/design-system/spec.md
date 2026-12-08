# Spec Delta

## ADDED Requirements

### Requirement: One source of colour and shape
The web client and the phone app SHALL take their colours and corner radii from `design/tokens.json`, and the build SHALL fail when either app's generated copy differs from it.

#### Scenario: A colour changes
- **WHEN** a colour in the tokens changes and the generator runs
- **THEN** both apps show the new colour, and `npm test` passes

#### Scenario: A copy is stale
- **WHEN** the tokens change without running the generator
- **THEN** `npm test` in the web client fails and names the stale file

#### Scenario: Unreadable text
- **WHEN** a token change makes body, muted or subtle text, or a colour's content colour, fall below 4.5:1 contrast
- **THEN** the web tests fail

### Requirement: The same look for a scan's state
A scan's state SHALL show with the same colour and words on the web and the phone: ready as success, queued and processing as info, failed as error, not uploaded as muted.

#### Scenario: Ready scan
- **WHEN** a scan is ready
- **THEN** the web badge and the phone chip both say "Splat ready" in the success colour with a dot
