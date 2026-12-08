# Spec Delta

## ADDED Requirements

### Requirement: Sign in on the web with the phone's account
The web client SHALL sign in through the same Cognito user pool and app client as the phone, with Google as the provider and the authorization code flow with PKCE, and SHALL hold no client secret.

#### Scenario: Invited user signs in
- **WHEN** an invited user chooses Sign in with Google and completes Google's consent
- **THEN** the web client receives tokens for the same user id the phone uses and shows that user's scans

#### Scenario: Callback with a mismatched state
- **WHEN** the sign-in callback's `state` does not match the one saved before the redirect
- **THEN** the web client discards the code and shows that sign-in failed

#### Scenario: Reload keeps the session
- **WHEN** a signed-in user reloads the page in the same tab
- **THEN** the web client renews its access token with the saved refresh token, saves the rotated refresh token, and stays signed in

#### Scenario: Sign out
- **WHEN** the user signs out
- **THEN** the web client revokes the refresh token, forgets its tokens and ends the Cognito managed-login session, so the next sign-in goes back through Google (which may choose the account itself while the browser is still signed in to Google)

### Requirement: List the user's scans on the web
The web client SHALL list every scan the service returns for the signed-in user, newest first, with its thumbnail when it has one, name, date, length, state, share of frames placed and room size.

#### Scenario: Scan still processing
- **WHEN** a listed scan is queued or processing
- **THEN** its state shows the job's latest message, and the list refreshes on its own until no scan is queued or processing

#### Scenario: Failed scan
- **WHEN** a listed scan failed
- **THEN** its state shows the failure message the job wrote

#### Scenario: Session expired
- **WHEN** the access token cannot be renewed
- **THEN** the web client shows the sign-in screen instead of an error
