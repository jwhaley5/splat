# Design

## Context

The scan service is an HTTP API in front of one Lambda. It trusts a shared key held in the app, and keeps everything under `scans/<id>/` in one bucket with no record of who made a scan (see `scan-upload`, `scan-cloud-status`). The app lists scans from its own SQLite database, so a scan only appears on the device that recorded it. Infrastructure is Terraform, and the Terraform state bucket is encrypted. The app runs on NitroUI with local Swift modules in `Modules/`; the simulator and the phone run the same code. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- One sign-in works the same on the simulator and the phone, and shows the same scans.
- Only invited people can sign in or start jobs.
- The app never holds a long-lived cloud credential or a shared secret.
- A second identity provider (Sign in with Apple) can be added later without app or API changes.
- The scan table becomes the home for per-scan run records.

**Non-Goals:**
- Sign in with Apple now, sharing scans between users, deleting scans, per-user quotas, passwords.
- Moving existing objects in storage.

## Decisions

**Cognito user pool with Google as the identity provider; the app talks only to Cognito.** The user pool issues the tokens, handles refresh and revocation, and is the one place providers are added. GitHub was considered first but is not standard OpenID Connect, so Cognito needs two proxy Lambdas to use it; Google is built in. A hand-rolled OAuth Lambda was rejected because it makes token, refresh and revocation code ours to maintain.

**Public app client, authorization code with PKCE, no client secret.** Managed login is opened in the system's secure web session and returns to a custom scheme (`splatstudio://auth/callback`). Alternative: embedding Google's sign-in SDK; rejected because it would tie the app to one provider.

**A small native auth module owns the whole token lifecycle.** It builds the PKCE request, runs the system web session, exchanges the code, stores the refresh token in the Keychain, renews the access token, and revokes on sign-out. JavaScript only asks for "an access token" and "the current user". This keeps tokens out of JavaScript and avoids needing SHA-256 and secure storage in the JS runtime. It uses platform pieces only (`ASWebAuthenticationSession`, CryptoKit, Keychain, `URLSession`). Alternative: the AppAuth library; it would work but adds a remote package to a build whose manifests Nitro generates, for about a hundred lines of code.

**Refresh tokens rotate, so the app refreshes through the token endpoint.** Cognito will not allow rotation together with the `ALLOW_REFRESH_TOKEN_AUTH` flow, so the client omits it and the native module sends `grant_type=refresh_token` to `/oauth2/token`. Every refresh returns a new refresh token, which the module must save in the Keychain each time. A 30-second grace period tolerates a retry after a dropped response.

**HTTP API JWT authorizer on every route.** API Gateway checks the access token's issuer, expiry and client before the Lambda runs; the Lambda reads the user's `sub` from the request context and never parses tokens. (Whether the authorizer's audience check matches Cognito's `client_id` claim on access tokens is verified in task 2.2.) The shared key and its secret are deleted at the end.

**Invite-only by a pre-sign-up check.** A small Lambda trigger rejects any federated sign-up whose email is unverified or not on a list given to Terraform as a variable. The refusal happens before an account exists, so there is nothing to clean up and no cost exposure. Alternative: Cognito groups after the fact; rejected because accounts would already exist.

**Owner is a record, not a storage prefix.** A DynamoDB table keyed by `scanId` alone holds one item per scan: owner, name, created date, duration, state, stage and later the quality and size figures. Keying by id makes "create this id unless it exists" a single atomic write, so two users cannot both claim one id; an index by owner lists a user's scans. The job needs only the id to update its row. The API checks the item (a consistent read) before issuing any link. Storage keeps `scans/<id>/...` because ids are unguessable and the trigger rule and job key pattern depend on that layout. Alternative: per-user prefixes; rejected because it changes the job, the trigger rule and every existing object. A non-owner gets "not found", so ids reveal nothing.

**The job writes stage and result changes into the table, not every progress message.** `status.json` stays the live source for the open review screen; the table holds the last known state so a list needs no per-scan storage reads. The job's role gets update access limited to this table.

**The scan list is local scans plus cloud scans, merged by id.** SQLite remains the device's record of what it recorded; the cloud list adds the rest. A cloud-only card has no recording actions. Alternative: replacing SQLite with the cloud list; rejected because recording and upload must work from local state and the list must show unuploaded scans.

**Save with the system share sheet from the viewer.** The viewer already holds the splat in its cache; saving copies it to a temporary file named after the scan and presents `UIActivityViewController`. No new permission is needed.

**One-time claim for earlier scans.** A script lists ownerless scan ids in storage and writes items for a chosen account with a conditional write, so it is safe to run twice and never overwrites.

**Sign in with Apple is deferred, not blocked.** The pool can take Apple as a second provider with no app change. It becomes necessary before App Store release because that review requires an equivalent private sign-in when other third-party sign-in is offered.

## Risks / Trade-offs

[The invite check runs only when an account is first created] -> removing an address from the list does not lock out someone who already signed in; disable their user in the pool.

[Google consent screen in testing mode] → only listed test users can sign in, which matches the invite list; publishing the app is a later decision.

[Lockout if the invite list is wrong] → the list is a Terraform variable, so fixing it is one apply; the existing admin access to the AWS account is unaffected.

[Existing scans unreachable after the key is removed] → the claim script runs before the key is deleted, and its result is checked in the list.

[A stale build after the key is removed] → expected: old builds fail with an authorization error. Deploy the backend and the new build together; there is one user.

[Refresh token stolen from a device] → it lives only in the Keychain, rotation and revocation are enabled on the client, and sign-out revokes it.

[Table and `status.json` disagree] → the table is only a summary; the review screen of an open scan reads `status.json` and the table is refreshed on stage changes and at the end.

[Google secret in Terraform state] → state is encrypted and private; the secret is passed from the environment and never written to the repository.

## Migration Plan

1. Create the Google OAuth client and list the invited emails (you).
2. Apply the identity and table infrastructure. This is additive; the shared key still works.
3. Deploy the API with authorizer, ownership and list; deploy the job with table writes.
4. Ship the app build with sign-in on the simulator and the phone, and sign in.
5. Run the claim script for your account; check the list shows existing scans.
6. Remove the shared key route, secret and config. Rollback before this step is redeploying the previous API version; after it, re-add the secret.

## Open Questions

- Which email addresses are invited (needed for step 2, not for building).
- Moving to the personal AWS account means the Google client needs its redirect URI for the new sign-in domain (both are already listed); steps are in `splat/README.md`.
- Whether to add Sign in with Apple soon after, or when preparing for the App Store.
