import { useAsync } from "@/api/useAsync";
import { useScanCamera } from "@/cameras";
import { getScanStore } from "./getScanStore";

export const useScans = () => {
    const camera = useScanCamera();
    return useAsync(
        async () =>
            (await getScanStore()).listWithAvailability((path) =>
                camera.recordingExists(path),
            ),
        [camera],
    );
};
