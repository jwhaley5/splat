# Tasks

## 1. Identity infrastructure

- [x] 1.1 Terraform: user pool, sign-in domain, public app client (code + PKCE, callback `splatstudio://auth/callback`, token revocation and refresh rotation on), Google provider fed from `TF_VAR` inputs, and an invite-list variable. Verify with `terraform plan`, then apply; the authorize URL for the app client redirects to Google. DONE in the development account: 9 resources added, then the client re-applied without `ALLOW_REFRESH_TOKEN_AUTH` (Cognito refuses it with refresh rotation). The authorize URL returns a 302 to accounts.google.com with the right client ID. A real browser sign-in is checked in 4.1.
- [x] 1.2 Pre-sign-up Lambda that refuses federated sign-ups whose email is unverified or not on the list. Verify with unit tests for listed, unlisted, unverified and mixed-case addresses, and by a sign-in attempt from an unlisted Google account being refused. DONE: 7 unit tests pass, and the deployed function accepts the invited address and refuses an unlisted one. A refusal through a real Google sign-in is checked in 5.4.
- [x] 1.3 Outputs for the app's public settings (sign-in domain, client id, region, API URL) and `config:write` updated to write them without any secret. Verify the generated `config.local.ts` has no key and the app typechecks. PARTLY DONE: outputs and `authConfig` are written, but the file still carries the old API key until 7.2 removes it.

## 2. Scan table and API

- [x] 2.1 Terraform: scan table (owner partition, scan sort, index by scan id, on-demand) and IAM for the API role. Verify with plan and apply, and an item written and read back with the CLI. DONE: table, index and IAM applied in development.
- [ ] 2.2 JWT authorizer on all routes. Verify with curl: no token and a token for another client are rejected with 401, and a real access token reaches the Lambda with its `sub` in the request context (settles whether the audience check accepts Cognito's `client_id`). PARTLY DONE: requests with no token, the old shared key, and a garbage token all return 401. A real access token reaching the Lambda is checked by `splat/auth/try_sign_in.py` (needs your browser sign-in).
- [x] 2.3 API handler: `POST /scans/{id}/upload` records the owner, name, date and duration with a conditional write and refuses another owner's id; `GET /scans` lists the caller's scans; `GET /scans/{id}` and links check ownership and answer "not found" to others; `PATCH /scans/{id}` renames. Verify with handler unit tests covering owner, other user, duplicate id, empty list and invalid id. DONE: 11 handler tests pass (moto) and the new API is deployed in development.
- [ ] 2.4 Return room size and quality figures in the list item and status. Verify with a test that the fields pass through. PARTLY DONE: the list returns `dimensions` and a test covers the pass-through; the job writing it is unproven until a real job runs.

## 3. Job writes run records

- [ ] 3.1 The job finds the scan's owner by the index and updates its item on stage changes and at the end, adding quality figures and room size when ready. Verify with unit tests using a fake table, then a real job moving an item through queued, processing and ready. PARTLY DONE: unit tests pass and the new image and job role are deployed in development. Not yet seen on a real job.
- [x] 3.2 A job for a scan with no item still finishes. Verify with a test that a missing item is logged and the status file is still written. DONE: covered by tests (missing row, failing table).

## 4. Native auth module

- [ ] 4.1 Scaffold the module and implement sign-in with the secure web session, PKCE and the code exchange, rejecting a mismatched state. Verify on the simulator: sign-in returns tokens and a cancelled session returns a distinct "cancelled" result. CODE WRITTEN and builds; the pure parts (PKCE against the RFC vector, redirect parsing, state check, token claims) pass a Mac test run. NOT YET RUN ON A DEVICE.
- [ ] 4.2 Keychain storage of the refresh token, silent renewal of the access token, current user email, and sign-out with revocation. Verify on the simulator: relaunch stays signed in, an expired access token renews, and sign-out removes the Keychain item. CODE WRITTEN and builds. NOT YET RUN ON A DEVICE.
- [ ] 4.3 Register the `splatstudio` URL scheme in the iOS project. Verify the callback returns to the app on the simulator and on the phone. NOT NEEDED for the web session: `ASWebAuthenticationSession` catches its own callback scheme, so no URL type is registered. Confirm on a device.

## 5. App sign-in

- [ ] 5.1 Sign-in screen and a gate in the root navigator driven by the auth module's session. Verify with a typecheck and on a device: signed-out shows only sign-in, signed-in opens the menu offline. CODE WRITTEN, typechecks and builds. NOT YET RUN ON A DEVICE.
- [ ] 5.2 One authenticated request helper that adds the credential, renews once on 401, then signs out. Replace the shared key in `scanApi` and upload. Verify with unit tests for pass, renew-and-retry and sign-out, and a real upload from the phone. PARTLY DONE: 4 unit tests pass. The helper does not retry after a 401: the native module renews the token ahead of expiry. Not yet exercised with a real upload.
- [ ] 5.3 Menu shows the signed-in email and a Sign out action. Verify sign-out returns to sign-in and local scans remain. CODE WRITTEN. NOT YET RUN ON A DEVICE.
- [ ] 5.4 "Not invited" and cancelled-sign-in messages. Verify an unlisted account shows the message and a cancelled session shows none. CODE WRITTEN (the "not invited" message and silent cancel). NOT YET RUN ON A DEVICE.

## 6. Scan library

- [ ] 6.1 Fetch the cloud list and merge it with local scans by id, with a cached last list for offline use. Verify with unit tests for merge cases (local only, cloud only, both, offline) and by seeing the phone's scans on the simulator. CODE WRITTEN and unit-tested (merge cases, saved list, offline fallback via the saved copy: 4 new tests). NOT YET SEEN ON TWO DEVICES.
- [ ] 6.2 Cloud-only cards and review screen: view splat, room size and status, without recording actions. Verify on the simulator with a scan recorded on the phone. CODE WRITTEN (cloud-only cards and review screen without recording actions). NOT YET RUN ON A DEVICE.
- [ ] 6.3 Rename syncs to the service and shows on the other device after refresh; a failed sync says so. Verify by renaming on one device and refreshing the other. CODE WRITTEN and unit-tested (saves locally, reports "not synced" when the service is unreachable, cloud-only scans rename the saved copy). NOT YET CHECKED ACROSS DEVICES.
- [ ] 6.4 Save action in the viewer using the share sheet, offered only once the splat has loaded. Verify the exported `.ply` is named after the scan and opens in Files. CODE WRITTEN (Save .ply button after the splat loads, share sheet with `<scan name>.ply`). NOT YET RUN ON A DEVICE.

## 7. Migration and cleanup

- [x] 7.1 Claim script for ownerless scans with conditional writes. Verify a dry run lists them, a real run assigns them, and a second run changes nothing. DONE in development: dry run listed 3 ownerless scans, 2 were claimed for your account (the old failed `room-test-1` was skipped), and a second run claimed none. 12 script and API tests pass.
- [x] 7.2 Remove the shared-key check, route fallback, secret and config. Verify an old-style request is rejected, the new build still works, and `terraform plan` shows no key resources. DONE: the shared-key secret, its output and its IAM access are removed and applied in development; the app no longer receives a key. An old-style request is refused (401 from the authorizer).
- [ ] 7.3 Update the README and the status document with the sign-in setup, the Google client steps and the invite list. Verify by following them from a clean checkout.

- [ ] 7.4 Moving from the development account to the personal account: apply Terraform there, confirm the Google client lists `https://splat-studio-000000000000.auth.us-east-1.amazoncognito.com/oauth2/idpresponse` (it was added when the client was created), set the invite list in the new tfvars, regenerate the app config, and add any new domain to Google. Steps are in `splat/README.md`. Verify a sign-in on the new account.

## 8. Integration check

- [ ] 8.1 Sign in as the same account on the simulator and the phone: record on the phone, see it on the simulator, wait for ready, view it on both, and save the `.ply` from the simulator. Sign in as an unlisted account and confirm it is refused.
