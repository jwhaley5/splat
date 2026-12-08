# Proposal

## Why

Scans can only be browsed on the phone. Checking a job, reading the share of frames placed or the room size, or comparing two scans side by side means picking up the phone or asking an agent with AWS access to read S3. A web page that signs in with the same Google account and lists the same scans makes that a browser tab. The `web/` folder holds an unrelated, unfinished "Image Studio" page from the first commit; the owner chose to replace it.

## What Changes

- `web/` becomes the Splat Studio web client: Vite, React, TypeScript, Tailwind CSS and daisyUI.
- Sign in with Google through the same Cognito user pool and app client as the phone (authorization code with PKCE), so the signed-in user is the same and sees the same scans. The invite list still decides who can sign in.
- A scan library: every scan the service lists for the user, newest first, with its thumbnail, name, date, length, state (with the job's message while it runs or when it failed), share of frames placed and room size. It refreshes while any scan is still being processed.
- The scan API answers cross-origin requests from the web client's origin (CORS), and the Cognito client accepts the web client's callback and sign-out addresses.
- Runs locally (`npm run dev` on `http://localhost:5173`) against the live API.

## Capabilities

### New Capabilities
- `web-scan-library`: signing in on the web and listing the user's scans.

### Modified Capabilities
- None. The phone app and the API's responses are unchanged.

## Impact

- `web/` (replaced), `splat/infra/api.tf`, `splat/infra/variables.tf`, `splat/infra/envs/development.tfvars`.
- One Terraform apply: the HTTP API's CORS settings and the Cognito app client's callback and sign-out lists, both changed in place. No Google console change: Google returns to Cognito's domain, not to the web page.
- Out of scope: hosting the page (a later change adds S3 + CloudFront or another host and registers its address), viewing splats in the page, uploading videos from the browser, renaming, experiment results.
