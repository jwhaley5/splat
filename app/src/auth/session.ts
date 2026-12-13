import { Auth } from "app-auth";
import { Platform } from "nitro-ui-core";
import { authConfig } from "@/config.local";

export type SessionState = {
    status: "signedOut" | "signedIn" | "unsupported";
    email?: string;
    /** The Google profile photo address, when the account has one. */
    picture?: string;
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
    set(email ? { status: "signedIn", email, picture: native.currentPicture() } : { status: "signedOut" });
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
    // The native module writes the session to the Keychain before it answers. If the answer is slow to arrive in
    // JavaScript, noticing the stored session keeps the screen from sticking on "Opening sign-in".
    const watcher = setInterval(() => {
        const email = native.currentUser();
        if (email && state.busy) {
            set({ status: "signedIn", email, picture: native.currentPicture(), busy: false });
        }
    }, 1000);
    try {
        const email = await native.signIn();
        // Skip it if the watcher already finished this attempt, or the user has since signed out.
        if (state.busy) {
            set({ status: "signedIn", email, picture: native.currentPicture(), busy: false });
        }
    } catch (reason) {
        if (state.busy) {
            set({ busy: false, error: messageFor(reason) });
        }
    } finally {
        clearInterval(watcher);
    }
};

export const signOut = async () => {
    const native = getAuth();
    if (!native || state.busy) {
        return;
    }
    set({ busy: true, error: undefined });
    try {
        await native.signOut();
        set({ status: "signedOut", email: undefined, picture: undefined, busy: false });
    } catch (reason) {
        // Still signed in: say so rather than showing a sign-in screen the Keychain would undo on the next launch.
        set({ busy: false, error: `Could not sign out: ${String(reason)}` });
    }
};

/** The session ended on the server side (revoked or expired). The Keychain is already cleared. */
export const markSignedOut = () => {
    if (state.status === "unsupported") {
        return;
    }
    set({ status: "signedOut", email: undefined, picture: undefined });
};

export const sessionStore = {
    subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    },
    getSnapshot: () => state,
};
