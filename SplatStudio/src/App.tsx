import { useEffect } from "react";
import { Platform } from "nitro-ui-core";
import { initSession } from "./auth/session";
import { useSession } from "./auth/useSession";
import { CameraProvider, getCamera } from "./cameras";
import { adoptAccount } from "./features/Scans/api/accountScope";
import { RootNavigator } from "./navigation/RootNavigator";
import { SignInScreen } from "./screens/SignInScreen";

initSession();

export const App = () => {
    const { status, email } = useSession();

    // The saved library belongs to one account. Tell it who is signed in before any screen reads it.
    useEffect(() => {
        if (status === "signedIn" && email) {
            void adoptAccount(email);
        }
    }, [status, email]);

    // Signing in swaps the whole tree, not a screen inside the native stack. The native stack did not repaint
    // when its only screen was replaced after returning from the sign-in browser.
    return (
        <CameraProvider value={Platform.OS === "ios" ? getCamera() : undefined}>
            {status === "signedOut" ? <SignInScreen /> : <RootNavigator />}
        </CameraProvider>
    );
};
