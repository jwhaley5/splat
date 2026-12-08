export type Config = {
    apiUrl: string;
    authDomain: string;
    clientId: string;
    /** Where Cognito returns after sign-in; must be in the app client's callback list. */
    redirectUri: string;
    /** Where Cognito returns after sign-out; must be in the app client's sign-out list. */
    signOutUri: string;
};

/** The settings from .env.local (see scripts/write-config.sh), or the names of the missing ones. */
export const readConfig = (): Config | { missing: string[] } => {
    const env = import.meta.env;
    const missing = (["VITE_API_URL", "VITE_AUTH_DOMAIN", "VITE_AUTH_CLIENT_ID"] as const).filter(
        (name) => !env[name],
    );
    if (missing.length > 0) {
        return { missing };
    }
    const origin = window.location.origin;
    return {
        apiUrl: env.VITE_API_URL!.replace(/\/$/, ""),
        authDomain: env.VITE_AUTH_DOMAIN!.replace(/\/$/, ""),
        clientId: env.VITE_AUTH_CLIENT_ID!,
        redirectUri: `${origin}/auth/callback`,
        signOutUri: `${origin}/`,
    };
};
