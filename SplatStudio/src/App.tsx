import { useEffect } from "react";
import { Platform } from "nitro-ui-core";
import { Appearance } from "nitro-ui-renderer";
import { CameraProvider, getCameras } from "./cameras";
import { RootNavigator } from "./navigation/RootNavigator";

export const App = () => {
    useEffect(() => {
        Appearance.setColorScheme("dark");
    }, []);

    return (
        <CameraProvider
            value={Platform.OS === "ios" ? getCameras() : undefined}
        >
            <RootNavigator />
        </CameraProvider>
    );
};
