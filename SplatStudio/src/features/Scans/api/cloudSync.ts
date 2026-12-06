import { fetchCloudScans } from "./scanApi";
import { getScanStore } from "./getScanStore";

/** Fetches the user's scans from the service and saves them, replacing the last saved list. */
export const syncCloudScans = async () => {
    const { scans } = await fetchCloudScans();
    await (await getScanStore()).replaceCloud(scans, new Date().toISOString());
};
