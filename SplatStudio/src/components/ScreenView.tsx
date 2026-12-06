import type { ReactNode } from "react";
import { useSafeAreaInsets, View } from "nitro-ui-renderer";
import { theme } from "@/theme";

export const ScreenView = ({ children }: { children: ReactNode }) => {
    const insets = useSafeAreaInsets();

    return (
        <View
            style={{ background: theme.gradients.background }}
            layout={{
                flex: 1,
                paddingTop: insets.top,
                paddingBottom: insets.bottom,
            }}
        >
            {children}
        </View>
    );
};
