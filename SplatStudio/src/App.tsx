import { Platform } from "nitro-ui-core";
import { initSession } from "./auth/session";
import { useSession } from "./auth/useSession";
import { CameraProvider, getCamera } from "./cameras";
import { RootNavigator } from "./navigation/RootNavigator";
import { SignInScreen } from "./screens/SignInScreen";

initSession();

export const App = () => {
    const { status } = useSession();

    // Signing in swaps the whole tree, not a screen inside the navigator. The native stack did not repaint
    // when its only screen was replaced after returning from the sign-in browser.
    return (
        <CameraProvider value={Platform.OS === "ios" ? getCamera() : undefined}>
            {status === "signedOut" ? <SignInScreen /> : <RootNavigator />}
        </CameraProvider>
    );
};
