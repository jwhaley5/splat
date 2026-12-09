import type { Config } from "../config";

/**
 * Google sign-in through Cognito's managed login: authorization code with PKCE, the same requests the phone's
 * Auth module makes. The access and ID tokens stay in memory; the refresh token is kept in sessionStorage so a
 * reload stays signed in and closing the tab signs out. Refresh tokens rotate, so every refresh saves the new one.
 */

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
}>;

export type SessionDeps = {
    config: Config;
    fetch: Fetch;
    storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
    navigate: (url: string) => void;
    random: (bytes: number) => Uint8Array;
    sha256: (data: Uint8Array<ArrayBuffer>) => Promise<Uint8Array>;
    now: () => number;
};

/** Who is signed in, from the ID token: shown in the header, never used to decide access. */
export type Profile = { email: string | undefined; name?: string; picture?: string };

export type SessionState = { status: "signedOut" } | ({ status: "signedIn" } & Profile);

const REFRESH_KEY = "splat.refreshToken";
const PENDING_KEY = "splat.pendingSignIn";
const SCOPES = "openid email profile";
// Renew a little early so a request never leaves with a token that expires on the way.
const EXPIRY_MARGIN_MS = 60_000;

export class SignInError extends Error {}

export const base64Url = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");

/** The claims of a JWT, without checking its signature: only used to show who is signed in. */
export const jwtClaims = (token: string): Record<string, unknown> => {
    try {
        const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        const text = new TextDecoder().decode(Uint8Array.from(atob(payload), (char) => char.charCodeAt(0)));
        const claims: unknown = JSON.parse(text);
        return typeof claims === "object" && claims !== null ? (claims as Record<string, unknown>) : {};
    } catch {
        return {};
    }
};

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);

/**
 * The page to return to after sign-in. Only a path on this app is accepted: "//host" or a scheme would send the
 * browser to another site, and a stored value may have been changed. Anything else falls back to the library.
 */
export const safeReturnPath = (path: unknown): string => {
    if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
        return "/";
    }
    // A control character could hide where the value really points.
    if (/[\u0000-\u001f\u007f]/.test(path)) {
        return "/";
    }
    try {
        // Resolve against a fixed origin: the path must stay on it.
        return new URL(path, "https://app.invalid").origin === "https://app.invalid" ? path : "/";
    } catch {
        return "/";
    }
};

/** The profile in an ID token. The picture is Google's photo address; only https is accepted, as it goes into an img. */
export const profileFrom = (claims: Record<string, unknown>): Profile => {
    const picture = text(claims.picture);
    return {
        email: text(claims.email),
        name: text(claims.name),
        picture: picture?.startsWith("https://") ? picture : undefined,
    };
};

type Tokens = { accessToken: string; expiresAt: number; profile: Profile };

export class AuthSession {
    private tokens: Tokens | undefined;
    private refreshing: Promise<string | undefined> | undefined;
    private completing: { search: string; done: Promise<string> } | undefined;
    private listeners = new Set<() => void>();
    private snapshot: SessionState;

    constructor(private deps: SessionDeps) {
        this.snapshot = this.compute();
    }

    /** The current state. The same object until something changes, as useSyncExternalStore needs. */
    state = (): SessionState => this.snapshot;

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    /** Sends the browser to Cognito's managed login, straight to Google, remembering the page to come back to. */
    async signIn(returnTo = "/"): Promise<void> {
        const { config, storage, random, sha256, navigate } = this.deps;
        const verifier = base64Url(random(32));
        const state = base64Url(random(16));
        const challenge = base64Url(await sha256(new TextEncoder().encode(verifier)));
        storage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, returnTo: safeReturnPath(returnTo) }));
        const query = new URLSearchParams({
            response_type: "code",
            client_id: config.clientId,
            redirect_uri: config.redirectUri,
            scope: SCOPES,
            identity_provider: "Google",
            state,
            code_challenge: challenge,
            code_challenge_method: "S256",
        });
        navigate(`${config.authDomain}/oauth2/authorize?${query}`);
    }

    /**
     * Finishes sign-in from the callback's query string, returning the page the user came from. Throws SignInError
     * with a message to show. Safe to call twice for the same callback (React runs effects twice in development):
     * the code is single use.
     */
    completeSignIn(search: string): Promise<string> {
        if (this.completing?.search !== search) {
            this.completing = { search, done: this.exchangeCode(search) };
        }
        return this.completing.done;
    }

    private async exchangeCode(search: string): Promise<string> {
        const params = new URLSearchParams(search);
        const pending = this.takePending();
        if (params.get("error")) {
            throw new SignInError(params.get("error_description") ?? "Sign-in was cancelled or refused.");
        }
        const code = params.get("code");
        // A state that is missing or different means this callback is not the answer to our request.
        if (!code || !pending || params.get("state") !== pending.state) {
            throw new SignInError("Sign-in could not be completed. Try again.");
        }
        const { config } = this.deps;
        await this.requestTokens({
            grant_type: "authorization_code",
            client_id: config.clientId,
            code,
            redirect_uri: config.redirectUri,
            code_verifier: pending.verifier,
        });
        return pending.returnTo;
    }

    /** A valid access token, renewed when needed, or undefined when there is no session left. */
    async accessToken(): Promise<string | undefined> {
        if (this.tokens && this.tokens.expiresAt - EXPIRY_MARGIN_MS > this.deps.now()) {
            return this.tokens.accessToken;
        }
        // One refresh at a time: rotation makes a second, concurrent refresh with the old token fail.
        this.refreshing ??= this.refresh().finally(() => {
            this.refreshing = undefined;
        });
        return this.refreshing;
    }

    /** Revokes the refresh token, forgets the session and ends the managed-login session at Cognito. */
    async signOut(): Promise<void> {
        const { config, storage, navigate } = this.deps;
        const refresh = storage.getItem(REFRESH_KEY);
        this.forget();
        if (refresh) {
            await this.post("/oauth2/revoke", { token: refresh, client_id: config.clientId }).catch(() => undefined);
        }
        const query = new URLSearchParams({ client_id: config.clientId, logout_uri: config.signOutUri });
        navigate(`${config.authDomain}/logout?${query}`);
    }

    /** Drops the session locally, for example when the API no longer accepts it. */
    forget(): void {
        this.tokens = undefined;
        this.deps.storage.removeItem(REFRESH_KEY);
        this.notify();
    }

    private async refresh(): Promise<string | undefined> {
        const refreshToken = this.deps.storage.getItem(REFRESH_KEY);
        if (!refreshToken) {
            this.forget();
            return undefined;
        }
        try {
            await this.requestTokens({
                grant_type: "refresh_token",
                client_id: this.deps.config.clientId,
                refresh_token: refreshToken,
            });
        } catch {
            this.forget();
            return undefined;
        }
        return this.tokens?.accessToken;
    }

    private async requestTokens(fields: Record<string, string>): Promise<void> {
        const response = await this.post("/oauth2/token", fields);
        const body = (await response.json()) as Record<string, unknown>;
        if (!response.ok || typeof body.access_token !== "string") {
            throw new SignInError("Sign-in could not be completed. Try again.");
        }
        const expiresIn = typeof body.expires_in === "number" ? body.expires_in : 3600;
        const idToken = typeof body.id_token === "string" ? body.id_token : undefined;
        this.tokens = {
            accessToken: body.access_token,
            expiresAt: this.deps.now() + expiresIn * 1000,
            // A refresh may come back without an ID token; keep the profile from the last one.
            profile: idToken ? profileFrom(jwtClaims(idToken)) : (this.tokens?.profile ?? { email: undefined }),
        };
        if (typeof body.refresh_token === "string") {
            this.deps.storage.setItem(REFRESH_KEY, body.refresh_token);
        }
        this.notify();
    }

    private post(path: string, fields: Record<string, string>) {
        return this.deps.fetch(`${this.deps.config.authDomain}${path}`, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams(fields).toString(),
        });
    }

    private takePending(): { verifier: string; state: string; returnTo: string } | undefined {
        const text = this.deps.storage.getItem(PENDING_KEY);
        this.deps.storage.removeItem(PENDING_KEY); // single use, whatever the outcome
        try {
            const value: unknown = text ? JSON.parse(text) : undefined;
            const pending = value as { verifier?: unknown; state?: unknown; returnTo?: unknown } | undefined;
            return typeof pending?.verifier === "string" && typeof pending.state === "string"
                ? { verifier: pending.verifier, state: pending.state, returnTo: safeReturnPath(pending.returnTo) }
                : undefined;
        } catch {
            return undefined;
        }
    }

    private compute(): SessionState {
        return this.tokens || this.deps.storage.getItem(REFRESH_KEY)
            ? { status: "signedIn", ...(this.tokens?.profile ?? { email: undefined }) }
            : { status: "signedOut" };
    }

    private notify() {
        this.snapshot = this.compute();
        this.listeners.forEach((listener) => listener());
    }
}

/** The session wired to the browser. */
export const browserSession = (config: Config) =>
    new AuthSession({
        config,
        fetch: (url, init) => fetch(url, init),
        storage: window.sessionStorage,
        navigate: (url) => window.location.assign(url),
        random: (bytes) => crypto.getRandomValues(new Uint8Array(bytes)),
        sha256: async (data) => new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
        now: () => Date.now(),
    });
