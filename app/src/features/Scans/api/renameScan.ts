import type { ScanStore } from "./ScanStore";
import { bumpLibraryGeneration, notifyLibraryChanged } from "./libraryEvents";

export type RenameOutcome = {
    /** False when the new name could not be sent to the service. It is saved on this device and retried later. */
    synced: boolean;
};

type Send = (id: string, name: string) => Promise<unknown>;

/** The service has no such scan: it was never uploaded, so there is nothing to sync. */
const notInCloud = (error: unknown) =>
    (error as { status?: number } | undefined)?.status === 404;

/**
 * Renames a scan on this device and in the cloud. The name is kept as "pending" until the service accepts it, so
 * a refresh of the cloud list cannot undo it and it is retried after the next refresh. A scan recorded elsewhere
 * has only its cloud copy; a scan never uploaded has no cloud copy (the service says so, and that is fine).
 */
export const renameScan = async (
    store: ScanStore,
    sendToCloud: Send,
    scan: { id: string; cloudOnly: boolean },
    name: string,
): Promise<RenameOutcome> => {
    const clean = name.trim();
    bumpLibraryGeneration();
    await store.setPendingRename(scan.id, clean);
    if (!scan.cloudOnly) {
        await store.rename(scan.id, clean);
    }
    await store.renameCloud(scan.id, clean);
    notifyLibraryChanged();
    try {
        await sendToCloud(scan.id, clean);
    } catch (error) {
        if (!notInCloud(error)) {
            return { synced: false };
        }
    }
    await store.clearPendingRename(scan.id, clean);
    notifyLibraryChanged();
    return { synced: true };
};

/** Sends renames that failed earlier. Run before a refresh so the refreshed list already has the new names. */
export const flushPendingRenames = async (store: ScanStore, sendToCloud: Send) => {
    for (const [id, name] of await store.pendingRenames()) {
        try {
            await sendToCloud(id, name);
        } catch (error) {
            if (!notInCloud(error)) {
                continue;
            }
        }
        await store.clearPendingRename(id, name);
    }
};
