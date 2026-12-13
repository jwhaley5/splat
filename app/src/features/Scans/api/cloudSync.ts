import { accountReady } from "./accountScope";
import { createCloudSync } from "./cloudSyncCore";
import { getScanStore } from "./getScanStore";
import { libraryGeneration } from "./libraryEvents";
import { fetchCloudScans, renameCloudScan } from "./scanApi";

/** Fetches the user's scans from the service and saves them, replacing the last saved list. */
export const syncCloudScans = createCloudSync({
    store: getScanStore,
    fetchScans: fetchCloudScans,
    sendRename: renameCloudScan,
    generation: libraryGeneration,
    ready: accountReady,
});
