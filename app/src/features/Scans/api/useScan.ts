import { useAsync } from "@/api/useAsync";
import { useCamera } from "@/cameras";
import { cloudOnlyScan, parseDimensions } from "../library";
import type { ScanDetails } from "../types";
import { accountReady } from "./accountScope";
import { getScanStore } from "./getScanStore";
import { scanFileExists } from "../room";

export const useScan = (id: string) => {
    const camera = useCamera();
    return useAsync<ScanDetails>(async () => {
        await accountReady();
        const store = await getScanStore();
        const local = await store.get(id);
        const cloud = await store.getCloud(id);
        const pending = (await store.pendingRenames()).get(id);
        if (local) {
            return {
                scan: { ...local, name: pending ?? (cloud?.name || local.name) },
                available:
                    local.status === "complete" &&
                    scanFileExists(camera, local.kind, local.relative_path),
                cloudOnly: false,
                dimensions: parseDimensions(cloud?.dimensions ?? null),
            };
        }
        if (!cloud) {
            throw new Error("This scan could not be found.");
        }
        return {
            scan: { ...cloudOnlyScan(cloud), name: pending ?? cloudOnlyScan(cloud).name },
            available: false,
            cloudOnly: true,
            dimensions: parseDimensions(cloud.dimensions),
        };
    }, [camera, id]);
};
