import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import type { Api } from "./api";
import { AuthSession, base64Url } from "./auth/session";
import { routeTree } from "./routeTree.gen";
import type { RouterContext } from "./routes/__root";

// When the session is renewed and which routes wait for it. A real AuthSession over a token endpoint the test
// controls, and a real router: router.load() runs the routes' beforeLoad, which is where the waiting happens.

const config = {
    apiUrl: "https://api.example",
    authDomain: "https://auth.example",
    clientId: "client-1",
    redirectUri: "http://localhost:5173/auth/callback",
    signOutUri: "http://localhost:5173/",
};

const idToken = `x.${base64Url(new TextEncoder().encode(JSON.stringify({ email: "me@example.com" })))}.y`;

/** A session with a refresh token in storage, as after a reload, and a token endpoint that answers when told to. */
const setup = (stored: boolean, answer: { status: number } = { status: 200 }) => {
    const store = new Map<string, string>(stored ? [["splat.refreshToken", "refresh-1"]] : []);
    let requests = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const session = new AuthSession({
        config,
        fetch: async () => {
            requests += 1;
            await gate;
            const ok = answer.status < 300;
            const body = ok ? { access_token: "access", id_token: idToken, expires_in: 3600, refresh_token: "refresh-2" } : { error: "invalid_grant" };
            return { ok, status: answer.status, json: async () => body };
        },
        storage: {
            getItem: (key) => store.get(key) ?? null,
            setItem: (key, value) => void store.set(key, value),
            removeItem: (key) => void store.delete(key),
        },
        navigate: () => undefined,
        random: (bytes) => new Uint8Array(bytes).fill(7),
        sha256: async () => new Uint8Array(32).fill(9),
        now: () => 1_000_000,
    });
    const routerAt = (path: string) =>
        createRouter({
            routeTree,
            history: createMemoryHistory({ initialEntries: [path] }),
            context: { session, api: {} as Api } satisfies RouterContext,
            scrollRestoration: false,
        });
    return { session, store, requests: () => requests, release, routerAt };
};

/**
 * Whether a promise settles within `ms`. A route's code is split into a chunk that loads on first use, which takes
 * a few milliseconds, so "did not settle" needs a margin well above that to mean "still waiting".
 */
const settlesWithin = async (promise: Promise<unknown>, ms: number) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outcome = await Promise.race([
        promise.then(() => true),
        new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(false), ms))),
    ]);
    clearTimeout(timer);
    return outcome;
};

describe("session renewal on routes", () => {
    it("asks for no token when nobody is signed in", async () => {
        const { requests, routerAt } = setup(false);
        await routerAt("/writing").load();
        await routerAt("/scans/abc-1").load();
        expect(requests()).toBe(0);
    });

    it("renews a stored session before the page renders, and a public page does not wait for it", async () => {
        const { requests, release, routerAt } = setup(true);
        const loading = routerAt("/writing/umeyama").load();
        // The token endpoint is closed: if this page waited for the renewal it would never finish.
        expect(await settlesWithin(loading, 2000)).toBe(true);
        expect(requests()).toBe(1);
        release();
    });

    it("keeps a signed-in page waiting until the renewal finishes", async () => {
        const { session, release, routerAt } = setup(true);
        const loading = routerAt("/scans/abc-1").load();
        expect(await settlesWithin(loading, 300)).toBe(false);
        release();
        await loading;
        expect(session.state()).toMatchObject({ status: "signedIn", email: "me@example.com" });
    });

    it("makes one request across several navigations", async () => {
        const { requests, release, routerAt } = setup(true);
        release();
        const router = routerAt("/writing");
        await router.load();
        await router.navigate({ to: "/scans/$id", params: { id: "abc-1" } });
        await router.navigate({ to: "/writing" });
        await router.navigate({ to: "/scans/$id", params: { id: "abc-2" } });
        expect(requests()).toBe(1);
    });

    it("does not renew a previous session on the sign-in callback", async () => {
        const { requests, routerAt } = setup(true);
        await routerAt("/auth/callback").load();
        expect(requests()).toBe(0);
    });

    it("leaves a public page in place when the stored session is dead, and signs out", async () => {
        const { session, store, release, routerAt } = setup(true, { status: 400 });
        const router = routerAt("/writing/umeyama");
        await router.load();
        release();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(router.state.location.pathname).toBe("/writing/umeyama");
        expect(session.state()).toEqual({ status: "signedOut" });
        expect(store.has("splat.refreshToken")).toBe(false);
    });

    it("keeps a signed-in page at its address when the stored session is dead", async () => {
        const { session, release, routerAt } = setup(true, { status: 400 });
        const router = routerAt("/scans/abc-1");
        const loading = router.load();
        release();
        await loading;
        // No redirect: Authenticated shows the sign-in screen here, and signing in returns to this scan.
        expect(router.state.location.pathname).toBe("/scans/abc-1");
        expect(session.state()).toEqual({ status: "signedOut" });
    });
});
