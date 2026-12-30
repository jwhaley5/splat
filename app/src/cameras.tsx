import { createContext, useContext } from "react";
import { Camera } from "app-camera";

let camera: Camera | undefined;

export const getCamera = (): Camera => {
    if (!camera) {
        camera = new Camera();
        camera.setScanMode(true);
    }
    return camera;
};

const CameraContext = createContext<Camera | undefined>(undefined);

export const CameraProvider = CameraContext.Provider;

export const useCameraAvailable = () => useContext(CameraContext) !== undefined;

/** The camera, or undefined on platforms without capture. */
export const useOptionalCamera = () => useContext(CameraContext);

export const useCamera = () => {
    const value = useContext(CameraContext);
    if (!value) {
        throw new Error("Camera is not available on this platform.");
    }
    return value;
};
