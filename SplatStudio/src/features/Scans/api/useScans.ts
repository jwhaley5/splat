import { useAsync } from "@/api/useAsync";
import { useCamera } from "@/cameras";
import { getScanStore } from "./getScanStore";

export const useScans = () => {
    const camera = useCamera();
    return useAsync(
        async () =>
            (await getScanStore()).listWithAvailability((path) =>
                camera.recordingExists(path),
            ),
        [camera],
    );
};
