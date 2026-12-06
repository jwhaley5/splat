import { Auth } from "app-auth";
import { Platform } from "nitro-ui-core";
import { authConfig } from "@/config.local";

export type SessionState = {
    status: "signedOut" | "signedIn" | "unsupported";
    email?: string;
    busy: boolean;
    error?: string;
};

const listeners = new Set<() => void>();
let auth: Auth | undefined;
let state: SessionState = { status: "signedOut", busy: false };

const set = (next: Partial<SessionState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
};

/** The native module, configured once. Undefined where there is none (only iOS has one). */
export const getAuth = (): Auth | undefined => {
    if (Platform.OS !== "ios") {
        return undefined;
    }
    if (!auth) {
        auth = new Auth();
        auth.configure(
            authConfig.domain,
            authConfig.clientId,
            authConfig.redirectUri,
            authConfig.signOutUri,
        );
    }
    return auth;
};

/** Reads the stored session from the Keychain. No network, so the app opens offline. */
export const initSession = () => {
    const native = getAuth();
    if (!native) {
        set({ status: "unsupported" });
        return;
    }
    const email = native.currentUser();
    set(email ? { status: "signedIn", email } : { status: "signedOut" });
};

export const messageFor = (reason: unknown): string | undefined => {
    const text = reason instanceof Error ? reason.message : String(reason);
    if (text.includes("cancelled")) {
        return undefined;
    }
    if (text.includes("not_invited")) {
        return "This Google account hasn't been invited yet.";
    }
    return text;
};

export const signIn = async () => {
    const native = getAuth();
    if (!native || state.busy) {
        return;
    }
    set({ busy: true, error: undefined });
    try {
        const email = await native.signIn();
        set({ status: "signedIn", email, busy: false });
    } catch (reason) {
        set({ busy: false, error: messageFor(reason) });
    }
};

export const signOut = async () => {
    const native = getAuth();
    if (!native || state.busy) {
        return;
    }
    set({ busy: true });
    try {
        await native.signOut();
    } finally {
        set({ status: "signedOut", email: undefined, busy: false });
    }
};

/** The session ended on the server side (revoked or expired). The Keychain is already cleared. */
export const markSignedOut = () =>
    set({ status: "signedOut", email: undefined, busy: false });

export const sessionStore = {
    subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    },
    getSnapshot: () => state,
};
