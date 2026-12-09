import { describe, expect, it } from "vitest";
import { AuthSession, base64Url, jwtClaims, profileFrom, safeReturnPath, SignInError, type SessionDeps } from "./session";

const config = {
    apiUrl: "https://api.example",
    authDomain: "https://auth.example",
    clientId: "client-1",
    redirectUri: "http://localhost:5173/auth/callback",
    signOutUri: "http://localhost:5173/",
};

const idToken = (claims: object) => `x.${base64Url(new TextEncoder().encode(JSON.stringify(claims)))}.y`;

/** A session over fake browser pieces. `refreshToken` is in storage before the session starts, as after a reload. */
const setup = (responses: Array<{ status: number; body: object }> = [], refreshToken?: string) => {
    const store = new Map<string, string>(refreshToken ? [["splat.refreshToken", refreshToken]] : []);
    const requests: Array<{ url: string; fields: Record<string, string> }> = [];
    const navigations: string[] = [];
    const now = 1_000_000;
    const deps: SessionDeps = {
        config,
        fetch: async (url, init) => {
            requests.push({ url, fields: Object.fromEntries(new URLSearchParams(init.body)) });
            const next = responses.shift() ?? { status: 500, body: {} };
            return { ok: next.status < 300, status: next.status, json: async () => next.body };
        },
        storage: {
            getItem: (key) => store.get(key) ?? null,
            setItem: (key, value) => void store.set(key, value),
            removeItem: (key) => void store.delete(key),
        },
        navigate: (url) => void navigations.push(url),
        random: (bytes) => new Uint8Array(bytes).fill(7),
        sha256: async () => new Uint8Array(32).fill(9),
        now: () => now,
    };
    return { session: new AuthSession(deps), store, requests, navigations };
};

const tokens = (refresh?: string) => ({
    status: 200,
    body: { access_token: "access", id_token: idToken({ email: "me@example.com" }), expires_in: 3600, ...(refresh && { refresh_token: refresh }) },
});

const startSignIn = async (session: AuthSession, navigations: string[], returnTo?: string) => {
    await session.signIn(returnTo);
    return new URL(navigations[navigations.length - 1]).searchParams;
};

describe("sign-in", () => {
    it("sends the browser to Cognito with Google, PKCE and a state", async () => {
        const { session, navigations } = setup();
        const query = await startSignIn(session, navigations);
        expect(navigations[0].startsWith("https://auth.example/oauth2/authorize?")).toBe(true);
        expect(query.get("identity_provider")).toBe("Google");
        expect(query.get("client_id")).toBe("client-1");
        expect(query.get("redirect_uri")).toBe(config.redirectUri);
        expect(query.get("scope")).toBe("openid email profile");
        expect(query.get("code_challenge_method")).toBe("S256");
        expect(query.get("code_challenge")).toBe(base64Url(new Uint8Array(32).fill(9)));
        expect(query.get("state")).toBe(base64Url(new Uint8Array(16).fill(7)));
    });

    it("remembers the page it started from and returns to it after the callback", async () => {
        const { session, navigations, store } = setup([tokens("refresh-1")]);
        const query = await startSignIn(session, navigations, "/scans/room-test-1?tab=chart");
        expect(JSON.parse(store.get("splat.pendingSignIn")!).returnTo).toBe("/scans/room-test-1?tab=chart");
        expect(await session.completeSignIn(`?code=abc&state=${query.get("state")}`)).toBe(
            "/scans/room-test-1?tab=chart",
        );
    });

    it("stores only a path on this app when sign-in starts", async () => {
        const { session, navigations, store } = setup([tokens("refresh-1")]);
        const query = await startSignIn(session, navigations, "//evil.example/scans/1");
        expect(JSON.parse(store.get("splat.pendingSignIn")!).returnTo).toBe("/");
        expect(await session.completeSignIn(`?code=abc&state=${query.get("state")}`)).toBe("/");
    });

    it("does not return to another site when the pending value was changed", async () => {
        const { session, navigations, store } = setup([tokens("refresh-1")]);
        const query = await startSignIn(session, navigations, "/scans/room-test-1");
        const pending = JSON.parse(store.get("splat.pendingSignIn")!);
        store.set("splat.pendingSignIn", JSON.stringify({ ...pending, returnTo: "https://evil.example/scans/1" }));
        expect(await session.completeSignIn(`?code=abc&state=${query.get("state")}`)).toBe("/");
    });

    it("exchanges the code with the saved verifier and keeps the refresh token", async () => {
        const { session, navigations, requests, store } = setup([tokens("refresh-1")]);
        const query = await startSignIn(session, navigations);
        await session.completeSignIn(`?code=abc&state=${query.get("state")}`);
        expect(requests[0].url).toBe("https://auth.example/oauth2/token");
        expect(requests[0].fields).toEqual({
            grant_type: "authorization_code",
            client_id: "client-1",
            code: "abc",
            redirect_uri: config.redirectUri,
            code_verifier: base64Url(new Uint8Array(32).fill(7)),
        });
        expect(session.state()).toEqual({ status: "signedIn", email: "me@example.com" });
        expect(store.get("splat.refreshToken")).toBe("refresh-1");
        expect(await session.accessToken()).toBe("access");
    });

    it("refuses a callback whose state does not match, without calling Cognito", async () => {
        const { session, navigations, requests } = setup([tokens("refresh-1")]);
        await startSignIn(session, navigations);
        await expect(session.completeSignIn("?code=abc&state=forged")).rejects.toBeInstanceOf(SignInError);
        expect(requests).toHaveLength(0);
        expect(session.state().status).toBe("signedOut");
    });

    it("reports a refused sign-in from the callback's error", async () => {
        const { session, navigations } = setup();
        await startSignIn(session, navigations);
        await expect(session.completeSignIn("?error=access_denied&error_description=Not+invited")).rejects.toThrow(
            "Not invited",
        );
    });

    it("uses the code once even when the callback is handled twice", async () => {
        const { session, navigations, requests } = setup([tokens("refresh-1")]);
        const query = await startSignIn(session, navigations);
        const search = `?code=abc&state=${query.get("state")}`;
        await Promise.all([session.completeSignIn(search), session.completeSignIn(search)]);
        expect(requests).toHaveLength(1);
        expect(session.state().status).toBe("signedIn");
    });
});

describe("tokens", () => {
    it("renews an expiring token once and saves the rotated refresh token", async () => {
        const { session, store, requests } = setup([tokens("refresh-2")], "refresh-1");
        const [first, second] = await Promise.all([session.accessToken(), session.accessToken()]);
        expect([first, second]).toEqual(["access", "access"]);
        expect(requests).toHaveLength(1);
        expect(requests[0].fields).toEqual({ grant_type: "refresh_token", client_id: "client-1", refresh_token: "refresh-1" });
        expect(store.get("splat.refreshToken")).toBe("refresh-2");
    });

    it("signs out locally when the refresh is refused", async () => {
        const { session, store } = setup([{ status: 400, body: { error: "invalid_grant" } }], "refresh-1");
        expect(session.state().status).toBe("signedIn");
        expect(await session.accessToken()).toBeUndefined();
        expect(session.state().status).toBe("signedOut");
        expect(store.has("splat.refreshToken")).toBe(false);
    });

    it("keeps the state object stable until something changes", async () => {
        const { session } = setup([tokens("refresh-2")], "refresh-1");
        const before = session.state();
        expect(session.state()).toBe(before);
        await session.accessToken();
        expect(session.state()).not.toBe(before);
        expect(session.state()).toEqual({ status: "signedIn", email: "me@example.com" });
    });
});

describe("sign-out", () => {
    it("revokes the refresh token, forgets it and ends the Cognito session", async () => {
        const { session, store, requests, navigations } = setup([{ status: 200, body: {} }], "refresh-1");
        await session.signOut();
        expect(requests[0]).toEqual({
            url: "https://auth.example/oauth2/revoke",
            fields: { token: "refresh-1", client_id: "client-1" },
        });
        expect(store.has("splat.refreshToken")).toBe(false);
        const logout = new URL(navigations[0]);
        expect(logout.origin + logout.pathname).toBe("https://auth.example/logout");
        expect(logout.searchParams.get("logout_uri")).toBe(config.signOutUri);
    });
});

describe("safeReturnPath", () => {
    it("keeps a path on this app", () => {
        expect(safeReturnPath("/")).toBe("/");
        expect(safeReturnPath("/scans/room-test-1?tab=chart")).toBe("/scans/room-test-1?tab=chart");
    });

    it("falls back to the library for another origin or anything that is not a path", () => {
        for (const path of [
            "//evil.example/scans/1",
            "https://evil.example/scans/1",
            "javascript:alert(1)",
            "/\\evil.example/scans/1",
            "scans/1",
            "/scans/\n1",
            "",
            undefined,
        ]) {
            expect(safeReturnPath(path)).toBe("/");
        }
    });
});

describe("jwtClaims", () => {
    it("reads the payload and tolerates garbage", () => {
        expect(jwtClaims(idToken({ email: "a@b.c" }))).toEqual({ email: "a@b.c" });
        expect(jwtClaims("not a token")).toEqual({});
    });
});

describe("profileFrom", () => {
    it("reads the name and Google photo, and accepts only an https photo", () => {
        expect(profileFrom({ email: "me@example.com", name: " Me ", picture: "https://lh3.googleusercontent.com/a/x=s96-c" })).toEqual({
            email: "me@example.com",
            name: "Me",
            picture: "https://lh3.googleusercontent.com/a/x=s96-c",
        });
        expect(profileFrom({ email: "me@example.com", picture: "javascript:alert(1)" }).picture).toBeUndefined();
        expect(profileFrom({ email: "me@example.com", picture: "http://example.com/a.png" }).picture).toBeUndefined();
        expect(profileFrom({})).toEqual({ email: undefined, name: undefined, picture: undefined });
    });
});
