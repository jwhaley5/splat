import { NavigationContainer, createStackNavigator } from "nitro-ui-navigation";
import { useCameraAvailable } from "@/cameras";
import { MenuScreen } from "@/screens/MenuScreen";
import { PhotosScreen } from "@/screens/PhotosScreen";
import { ReviewScreen } from "@/screens/ReviewScreen";
import { ScanScreen } from "@/screens/ScanScreen";
import { ScansScreen } from "@/screens/ScansScreen";
import { ViewerScreen } from "@/screens/ViewerScreen";
import { theme } from "@/theme";
import type { RootStackParamList } from "./types";

const Stack = createStackNavigator<RootStackParamList>();

export const RootNavigator = () => {
    const cameraAvailable = useCameraAvailable();
    console.log("[Auth] js: RootNavigator render");

    return (
        <NavigationContainer>
            <Stack.Navigator
                screenOptions={{ headerTintColor: theme.colors.text }}
            >
                <Stack.Screen
                    name="Menu"
                    component={MenuScreen}
                    options={{ headerShown: false }}
                />
                {cameraAvailable && (
                    <>
                        <Stack.Screen
                            name="Scan"
                            component={ScanScreen}
                            options={{ title: "Capture", headerShown: false }}
                        />
                        <Stack.Screen
                            name="Review"
                            component={ReviewScreen}
                            options={{ title: "Review" }}
                        />
                        <Stack.Screen
                            name="Scans"
                            component={ScansScreen}
                            options={{ title: "Your scans" }}
                        />
                        <Stack.Screen
                            name="Photos"
                            component={PhotosScreen}
                            options={{ title: "Your photos" }}
                        />
                        <Stack.Screen
                            name="Viewer"
                            component={ViewerScreen}
                            options={{ title: "Splat", headerShown: false }}
                        />
                    </>
                )}
            </Stack.Navigator>
        </NavigationContainer>
    );
};
