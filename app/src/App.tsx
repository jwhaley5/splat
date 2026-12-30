import { useEffect } from "react";
import { Platform } from "nitro-ui-core";
import { View } from "nitro-ui-renderer";
import { initSession } from "./auth/session";
import { useSession } from "./auth/useSession";
import { CameraProvider, getCamera } from "./cameras";
import {
    loadOnboarding,
    useOnboarding,
} from "./features/Onboarding/onboarding";
import { OnboardingFlow } from "./features/Onboarding/OnboardingFlow";
import { adoptAccount } from "./features/Scans/api/accountScope";
import { RootNavigator } from "./navigation/RootNavigator";
import { SignInScreen } from "./screens/SignInScreen";
import { theme } from "./theme";

initSession();

export const App = () => {
    const { status, email } = useSession();
    const onboarding = useOnboarding(email);

    // The saved library belongs to one account. Tell it who is signed in before any screen reads it.
    useEffect(() => {
        if (status === "signedIn" && email) {
            void adoptAccount(email);
            void loadOnboarding(email);
        }
    }, [status, email]);

    // Signing in swaps the whole tree, not a screen inside the native stack. The native stack did not repaint
    // when its only screen was replaced after returning from the sign-in browser.
    return (
        <CameraProvider value={Platform.OS === "ios" ? getCamera() : undefined}>
            {status === "signedOut" ? (
                <SignInScreen />
            ) : status === "signedIn" && onboarding === "needed" ? (
                <OnboardingFlow />
            ) : status === "signedIn" && onboarding === "unknown" ? (
                // A moment while the saved answer is read, so the home page does not flash before the walkthrough.
                <View
                    style={{ background: theme.colors.background }}
                    layout={{ flex: 1 }}
                />
            ) : (
                <RootNavigator />
            )}
        </CameraProvider>
    );
};
