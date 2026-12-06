import { useNavigation, useRoute } from "nitro-ui-navigation";
import type { StackNavigationProp } from "nitro-ui-navigation";

export type RootStackParamList = {
    Menu: undefined;
    Scan: undefined;
    Review: { id: string };
    Scans: undefined;
    Camera: undefined;
    Photos: undefined;
};

export function useRootNavigation() {
    return useNavigation<StackNavigationProp<RootStackParamList>>();
}
export function useRouteParams<
    Name extends keyof RootStackParamList,
>(): RootStackParamList[Name] {
    return useRoute().params as RootStackParamList[Name];
}
