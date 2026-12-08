# Spec Delta

## ADDED Requirements

### Requirement: The user's photo where they are signed in
The web client and the phone app SHALL show the signed-in user's Google photo when the account has one, and initials or nothing otherwise, accepting only https addresses.

#### Scenario: Account with a photo
- **WHEN** a user with a Google photo signs in
- **THEN** the web header and the phone menu show it
