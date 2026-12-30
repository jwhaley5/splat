import type { ReactNode } from "react";
import { View, type LayoutLength } from "nitro-ui-renderer";
import { BlurDrawerHost } from "app-ui";
import { theme } from "@/theme";

/**
 * A menu that slides in from the left over the blurred page, opened by a drag from the left edge or by
 * `open`. A drag back, a flick or a tap beside the panel closes it and reports through `onOpenChange`.
 */
export const BlurDrawer = ({
    open,
    onOpenChange,
    drawer,
    drawerWidth = "84%",
    children,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    drawer: ReactNode;
    drawerWidth?: LayoutLength;
    children: ReactNode;
}) => (
    <BlurDrawerHost
        isOpen={open}
        onOpenChange={onOpenChange}
        tint={theme.colors.overlay}
        layout={{ flex: 1 }}
    >
        <View layout={{ flex: 1 }}>{children}</View>
        <View
            layout={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: drawerWidth,
            }}
        >
            {drawer}
        </View>
    </BlurDrawerHost>
);
