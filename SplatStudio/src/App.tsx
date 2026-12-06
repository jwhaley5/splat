import { Platform } from "nitro-ui-core";
import { CameraProvider, getCamera } from "./cameras";
import { RootNavigator } from "./navigation/RootNavigator";

export const App = () => {
    return (
        <CameraProvider value={Platform.OS === "ios" ? getCamera() : undefined}>
            <RootNavigator />
        </CameraProvider>
    );
};
