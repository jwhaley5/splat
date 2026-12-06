import { useAsync } from "@/api/useAsync";
import { useScanCamera } from "@/cameras";
import type { ScanDetails } from "../types";
import { getScanStore } from "./getScanStore";

export const useScan = (id: string) => {
    const camera = useScanCamera();
    return useAsync<ScanDetails>(async () => {
        const scan = await (await getScanStore()).get(id);
        if (!scan) {
            throw new Error("This scan could not be found.");
        }
        return {
            scan,
            available:
                scan.status === "complete" &&
                camera.recordingExists(scan.relative_path),
        };
    }, [camera, id]);
};
