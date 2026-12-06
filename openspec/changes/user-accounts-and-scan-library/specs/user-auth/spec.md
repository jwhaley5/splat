# Spec Delta

## Purpose

Let invited people sign in to Splat Studio with an existing account, keep them signed in across launches and devices, and keep everyone else out of the cloud service.

## ADDED Requirements

### Requirement: Require sign-in
The app SHALL show a sign-in screen, and nothing else, whenever it has no valid session.

#### Scenario: First launch
- **WHEN** the app opens with no stored session
- **THEN** it shows the sign-in screen with a Google sign-in action

#### Scenario: Signed in
- **WHEN** the app opens with a stored session
- **THEN** it opens to the menu without asking the user to sign in again, even with no network connection

### Requirement: Sign in through the system browser session
The app SHALL sign the user in through the system's secure web sign-in session using the authorization code flow with PKCE, so the app never sees the user's Google password.

#### Scenario: Successful sign-in
- **WHEN** the user chooses Google sign-in and approves access
- **THEN** the session opens, the app shows the menu and the signed-in email address is available to show

#### Scenario: User cancels
- **WHEN** the user closes the sign-in session without finishing
- **THEN** the app stays on the sign-in screen with no error shown

#### Scenario: Tampered callback
- **WHEN** the sign-in callback returns a state value that does not match the request
- **THEN** the app discards it and does not sign in

### Requirement: Admit only invited accounts
The system SHALL let only accounts on the invite list sign in, and SHALL refuse every other account before creating an account for it.

#### Scenario: Invited account
- **WHEN** an account whose verified email is on the invite list signs in
- **THEN** sign-in succeeds

#### Scenario: Uninvited account
- **WHEN** any other account signs in
- **THEN** no account is created and the app shows that the account has not been invited

#### Scenario: Unverified email
- **WHEN** the identity provider reports the email as unverified
- **THEN** sign-in is refused even if the address is on the list

### Requirement: Keep the session securely and renew it silently
The app SHALL keep the session only in the device's Keychain and SHALL renew the short-lived access credential without user action while the session is valid.

#### Scenario: Credential expires while the app is in use
- **WHEN** a request is made after the access credential has expired and the session is still valid
- **THEN** the app renews the credential and completes the request

#### Scenario: Session no longer valid
- **WHEN** renewal is refused because the session was revoked or has expired
- **THEN** the app clears the session and returns to the sign-in screen, and recordings and scans stored on the device are kept

#### Scenario: Pending uploads after sign-in
- **WHEN** an upload failed because the session ended and the user signs in again
- **THEN** the scan can be uploaded again from its review screen

### Requirement: Sign out
The app SHALL let the user sign out, which SHALL remove the session from the device and end it on the server.

#### Scenario: Sign out
- **WHEN** the user signs out
- **THEN** the Keychain session is deleted, the renewal credential is revoked, and the app shows the sign-in screen

#### Scenario: Local data after sign-out
- **WHEN** the user signs out
- **THEN** recordings and photos on the device are not deleted
