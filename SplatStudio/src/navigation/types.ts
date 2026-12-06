import { useNavigation, useRoute } from "nitro-ui-navigation";
import type { StackNavigationProp } from "nitro-ui-navigation";
import type { RoomDimensions } from "@/features/Scans/types";

export type RootStackParamList = {
    SignIn: undefined;
    Menu: undefined;
    Scan: undefined;
    Review: { id: string };
    Scans: undefined;
    Photos: undefined;
    Viewer: {
        url: string;
        cacheKey: string;
        title: string;
        dimensions?: RoomDimensions;
    };
};

export function useRootNavigation() {
    return useNavigation<StackNavigationProp<RootStackParamList>>();
}
export function useRouteParams<
    Name extends keyof RootStackParamList,
>(): RootStackParamList[Name] {
    return useRoute().params as RootStackParamList[Name];
}
