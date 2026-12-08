# Proposal

## Status

DONE (2026-12-07), recorded after the fact.

## Why

The owner asked to see their Google profile photo on the website and in the phone app.

## What Changes

- Cognito copies Google's `picture` into the user (attribute mapping, applied to development). It is refreshed at each Google sign-in, and every token refresh carries it in the ID token.
- Web: the session reads `name` and `picture` (https only) from the ID token; the header shows a round photo with initials as a fallback, plus name and email.
- Phone: the Auth module keeps the photo address in the Keychain on sign-in and refresh (`currentPicture()`), clears it on sign-out; the menu shows it beside "Signed in as".

## Capabilities

### New Capabilities
- `profile-photo`: the signed-in user's photo on web and phone.
