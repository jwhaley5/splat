import { Platform } from "nitro-ui-core";
import { initSession } from "./auth/session";
import { CameraProvider, getCamera } from "./cameras";
import { RootNavigator } from "./navigation/RootNavigator";

initSession();

export const App = () => {
    return (
        <CameraProvider value={Platform.OS === "ios" ? getCamera() : undefined}>
            <RootNavigator />
        </CameraProvider>
    );
};
