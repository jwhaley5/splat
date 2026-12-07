import type { CloudScanSummary } from "../types";
import type { ScanStore } from "./ScanStore";
import { notifyLibraryChanged } from "./libraryEvents";
import { flushPendingRenames } from "./renameScan";

type Deps = {
    store: () => Promise<ScanStore>;
    fetchScans: () => Promise<{ scans: CloudScanSummary[] }>;
    sendRename: (id: string, name: string) => Promise<unknown>;
    generation: () => number;
    ready: () => Promise<void>;
};

/**
 * Builds the refresh of the saved cloud list. One refresh runs at a time (callers during a run share it), pending
 * renames go out first, and a list is dropped if something that makes it stale happened while it was in flight:
 * a rename, or a different account signing in.
 */
export const createCloudSync = (deps: Deps) => {
    let running: Promise<void> | undefined;

    const run = async () => {
        await deps.ready();
        const store = await deps.store();
        await flushPendingRenames(store, deps.sendRename);
        const before = deps.generation();
        const { scans } = await deps.fetchScans();
        if (deps.generation() !== before) {
            return;
        }
        await store.replaceCloud(scans, new Date().toISOString());
        notifyLibraryChanged();
    };

    return () => {
        running ??= run().finally(() => {
            running = undefined;
        });
        return running;
    };
};
