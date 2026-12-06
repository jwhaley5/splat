import { useAsync } from "@/api/useAsync";
import { useCamera } from "@/cameras";
import { cloudOnlyScan } from "../library";
import type { ScanDetails } from "../types";
import { getScanStore } from "./getScanStore";

export const useScan = (id: string) => {
    const camera = useCamera();
    return useAsync<ScanDetails>(async () => {
        const store = await getScanStore();
        const local = await store.get(id);
        const cloud = await store.getCloud(id);
        if (local) {
            return {
                scan: { ...local, name: cloud?.name || local.name },
                available:
                    local.status === "complete" &&
                    camera.recordingExists(local.relative_path),
                cloudOnly: false,
                dimensions_json: cloud?.dimensions ?? null,
            };
        }
        if (!cloud) {
            throw new Error("This scan could not be found.");
        }
        return {
            scan: cloudOnlyScan(cloud),
            available: false,
            cloudOnly: true,
            dimensions_json: cloud.dimensions,
        };
    }, [camera, id]);
};
