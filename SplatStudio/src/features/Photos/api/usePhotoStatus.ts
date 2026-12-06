import { useEffect, useState } from "react";
import { usePhotoCamera } from "@/cameras";
import { syncPhotoLibrary } from "./syncPhotoLibrary";

export const usePhotoStatus = () => {
    const camera = usePhotoCamera();
    const [status, setStatus] = useState("Starting camera…");

    useEffect(() => {
        camera.onStatusChange = (message) => {
            setStatus(message);
            if (message.startsWith("Photo saved")) {
                Promise.resolve()
                    .then(() => syncPhotoLibrary(camera.listPhotos()))
                    .catch((error) =>
                        setStatus(
                            `Photo saved, but the library could not update: ${String(
                                error,
                            )}`,
                        ),
                    );
            }
        };
        return () => {
            camera.onStatusChange = undefined;
        };
    }, [camera]);

    return status;
};
