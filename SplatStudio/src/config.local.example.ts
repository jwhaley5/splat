// Copy to config.local.ts (gitignored) or generate it with `bun run config:write`.
export const apiConfig = {
    url: "https://example.execute-api.us-east-1.amazonaws.com",
    key: "replace-me",
};

export const authConfig = {
    domain: "https://splat-studio-000000000000.auth.us-east-1.amazoncognito.com",
    clientId: "replace-me",
    redirectUri: "splatstudio://auth/callback",
    signOutUri: "splatstudio://auth/signout",
};
