import { getScanStore } from "./getScanStore";
import { bumpLibraryGeneration, notifyLibraryChanged } from "./libraryEvents";
import { clearRemoteViews } from "./remoteStatus";

const OWNER_KEY = "cloud_owner";

let ready: Promise<void> = Promise.resolve();

/** Resolves once the saved library has been checked against the signed-in account. Await it before reading it. */
export const accountReady = () => ready;

/**
 * Tells the library which account is signed in. The saved cloud list belongs to one account: when a different one
 * signs in on this device, the old list, its pending renames and its upload states are dropped, so nothing from the
 * first account shows to the second. The first account to sign in after this was introduced keeps what is saved, as
 * those scans were recorded here before accounts existed.
 */
export const adoptAccount = (email: string): Promise<void> => {
    // One at a time, in the order asked, so two calls cannot both read the old owner before either writes.
    const previous = ready;
    ready = (async () => {
        await previous;
        const store = await getScanStore();
        const owner = email.trim().toLowerCase();
        const saved = await store.getSetting(OWNER_KEY);
        if (saved === owner) {
            return;
        }
        if (saved !== undefined) {
            await store.forgetCloudAccount();
            clearRemoteViews();
            bumpLibraryGeneration();
        }
        await store.setSetting(OWNER_KEY, owner);
        notifyLibraryChanged();
    })().catch(() => undefined);
    return ready;
};
