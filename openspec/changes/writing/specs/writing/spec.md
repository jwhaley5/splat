# Spec Delta

## ADDED Requirements

### Requirement: Engineering write-ups on the web
The web client SHALL list its posts at `/writing`, newest first, and show each at `/writing/<slug>`, without signing in, and SHALL load nothing from other sites to render them.

#### Scenario: Open a post from the index
- **WHEN** someone selects a post on `/writing`
- **THEN** the post opens at its own address with its title, date, reading time and tags, and Back returns to the index

#### Scenario: Unknown post
- **WHEN** someone opens `/writing/<slug>` for a slug with no post
- **THEN** the page says there is no post at that address

#### Scenario: From a figure to its post
- **WHEN** a scan's page shows its ARKit alignment
- **THEN** the figure links to the post that explains how it is computed
