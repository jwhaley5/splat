import type { ScanStore } from "./ScanStore";

export type RenameOutcome = {
    /** False when the new name could not be sent to the service. It is still saved on this device. */
    synced: boolean;
};

/**
 * Renames a scan on this device and in the cloud. A scan that was never uploaded has nothing to sync.
 * A scan recorded elsewhere has only its cloud copy.
 */
export const renameScan = async (
    store: ScanStore,
    sendToCloud: (id: string, name: string) => Promise<unknown>,
    scan: { id: string; cloudOnly: boolean; remote_state: string },
    name: string,
): Promise<RenameOutcome> => {
    if (!scan.cloudOnly) {
        await store.rename(scan.id, name);
    }
    await store.renameCloud(scan.id, name);
    if (!scan.cloudOnly && scan.remote_state === "not_uploaded") {
        return { synced: true };
    }
    try {
        await sendToCloud(scan.id, name.trim());
        return { synced: true };
    } catch {
        return { synced: false };
    }
};
