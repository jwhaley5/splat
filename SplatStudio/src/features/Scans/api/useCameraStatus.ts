import { useEffect, useState } from "react";
import type { Camera } from "app-camera";
import { syncPhotoLibrary } from "@/features/Photos/api/syncPhotoLibrary";

export const STARTING = "Starting camera…";
export const TAKING_PHOTO = "Taking photo…";

const PHOTO_SAVED = "Photo saved in this app. Take another!";

const ROUTINE_STATUSES = new Set([
    STARTING,
    TAKING_PHOTO,
    PHOTO_SAVED,
    "Ready to scan.",
    "Move around your subject and take photos.",
]);

export const isCameraProblem = (status: string) =>
    !ROUTINE_STATUSES.has(status);

export const useCameraStatus = (camera: Camera) => {
    const [status, setStatus] = useState(STARTING);

    useEffect(() => {
        camera.onStatusChange = (message) => {
            setStatus(message);
            if (message === PHOTO_SAVED) {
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
