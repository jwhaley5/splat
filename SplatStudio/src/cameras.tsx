import { createContext, useContext } from "react";
import { Camera } from "app-camera";

type Cameras = { photo: Camera; scan: Camera };

let cameras: Cameras | undefined;

export const getCameras = (): Cameras => {
    if (!cameras) {
        const scan = new Camera();
        scan.setScanMode(true);
        cameras = { photo: new Camera(), scan };
    }
    return cameras;
};

const CameraContext = createContext<Cameras | undefined>(undefined);

export const CameraProvider = CameraContext.Provider;

export const useCameraAvailable = () => useContext(CameraContext) !== undefined;

const useCameras = () => {
    const value = useContext(CameraContext);
    if (!value) {
        throw new Error("Camera is not available on this platform.");
    }
    return value;
};

export const usePhotoCamera = () => useCameras().photo;

export const useScanCamera = () => useCameras().scan;
