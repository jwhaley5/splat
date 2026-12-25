# Spec Delta

## ADDED Requirements

### Requirement: Renew the session before the page renders
When the web client loads with a stored session, it SHALL start renewing the access token before any route renders, and SHALL NOT start a renewal when there is no stored session or when the address is `/auth/callback`.

#### Scenario: Reload while signed in
- **WHEN** someone with a stored session reloads any page
- **THEN** a renewal starts before the page renders, and the header shows their email once it finishes

#### Scenario: Not signed in
- **WHEN** someone with no stored session opens any page
- **THEN** no token request is made

#### Scenario: Sign-in callback
- **WHEN** the browser opens `/auth/callback`
- **THEN** no renewal runs for a previous session; the callback signs in instead

#### Scenario: Several navigations
- **WHEN** someone moves between pages while a renewal is running or after it has finished
- **THEN** no second token request is made for the same access token

### Requirement: Public pages never wait for the session
Pages that are open without signing in, including `/writing` and its posts and `/design`, SHALL render without waiting for a renewal, and a failed renewal SHALL NOT redirect or show an error on them.

#### Scenario: Slow network on a post
- **WHEN** a signed-in author opens a post and the token request is slow
- **THEN** the post renders at once and the header shows their email when the request finishes

#### Scenario: Dead session on a public page
- **WHEN** the stored session can no longer be renewed and someone opens a post
- **THEN** the post stays on screen, the stored session is forgotten, and the header shows no signed-in user

### Requirement: Signed-in pages wait for the renewal
The library (`/`) and a scan's page (`/scans/<id>`) SHALL wait for the renewal to finish before choosing between their content and the sign-in screen, and SHALL show the sign-in screen at the same address, not a different one, when there is no session.

#### Scenario: Reload on a scan with a live session
- **WHEN** someone with a live session reloads `/scans/<id>`
- **THEN** the page shows the scan without first showing the sign-in screen

#### Scenario: Reload on a scan with a dead session
- **WHEN** someone whose stored session can no longer be renewed reloads `/scans/<id>`
- **THEN** the page shows the sign-in screen at `/scans/<id>`, and signing in returns to that scan

#### Scenario: Unknown address
- **WHEN** someone opens an address that matches no page
- **THEN** the library appears behind the same wait and sign-in screen
