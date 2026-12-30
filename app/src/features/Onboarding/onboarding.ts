import { useSyncExternalStore } from "react";
import { getScanStore } from "@/features/Scans/api/getScanStore";

/**
 * Whether the signed-in account still needs the new-user walkthrough. `unknown` while the saved answer is being
 * read, so the app can wait instead of flashing the home page first.
 */
export type OnboardingState = "unknown" | "needed" | "done";

/** A screen the walkthrough asked the home page to open once it is showing. */
export type OnboardingNextRoute = "Scan";

let state: OnboardingState = "unknown";
let account: string | undefined;
let nextRoute: OnboardingNextRoute | undefined;
const listeners = new Set<() => void>();

const set = (next: OnboardingState) => {
    state = next;
    listeners.forEach((listener) => listener());
};

const normalize = (email: string) => email.trim().toLowerCase();
const settingKey = (owner: string) => `onboarded:${owner}`;

/** Reads whether this account has finished the walkthrough on this device. */
export const loadOnboarding = async (email: string): Promise<void> => {
    const owner = normalize(email);
    if (owner === account && state !== "unknown") {
        return;
    }
    account = owner;
    set("unknown");
    let saved: string | undefined;
    try {
        saved = await (await getScanStore()).getSetting(settingKey(owner));
    } catch {
        // Unreadable storage should not trap anyone in the walkthrough: treat them as new and let them through.
    }
    if (account === owner) {
        set(saved === "1" ? "done" : "needed");
    }
};

/** Ends the walkthrough and remembers it for this account, optionally opening a screen next. */
export const finishOnboarding = (then?: OnboardingNextRoute) => {
    nextRoute = then;
    set("done");
    const owner = account;
    if (owner !== undefined) {
        void getScanStore()
            .then((store) => store.setSetting(settingKey(owner), "1"))
            .catch(() => undefined);
    }
};

/** Shows the walkthrough again, from the menu. Finishing or skipping it ends it as before. */
export const replayOnboarding = () => set("needed");

/** The screen the walkthrough asked for, if any. Read it while rendering; clear it once it has been used. */
export const peekOnboardingNextRoute = () => nextRoute;

export const clearOnboardingNextRoute = () => {
    nextRoute = undefined;
};

/**
 * The walkthrough state for the account signed in as `email`. It reads `unknown` until that account's answer has
 * been loaded, so after one account signs out and another signs in, the first account's answer never shows.
 */
export const useOnboarding = (email: string | undefined): OnboardingState =>
    useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () =>
            email !== undefined && normalize(email) === account
                ? state
                : "unknown",
    );
