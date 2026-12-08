// The app's service settings live in src/config.local.ts, which is gitignored and comes from one of:
//   - `bun run config:write`: the real values, from the Terraform outputs (splat/infra). Do this to run the app.
//   - `bun run typecheck` on a fresh checkout: scripts/ensure-config.sh copies this file in, so types resolve.
//   - copying this file by hand.
// These placeholders cannot reach the service; a build that carries them says so on the sign-in screen
// (src/configCheck.ts). All real values are public identifiers, not secrets.
export const apiConfig = {
    url: "https://example.execute-api.us-east-1.amazonaws.com",
};

export const authConfig = {
    domain: "https://splat-studio-000000000000.auth.us-east-1.amazoncognito.com",
    clientId: "replace-me",
    redirectUri: "splatstudio://auth/callback",
    signOutUri: "splatstudio://auth/signout",
};
