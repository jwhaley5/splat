import { type ReactNode, useEffect, useState } from "react";
import { useSafeAreaInsets, View } from "nitro-ui-renderer";
import { SplatView, SplatViewHost } from "app-splatview";
import { useScreenSize } from "@/components/useIsLandscape";
import { theme } from "@/theme";

const { colors } = theme;

/** The widest the text and buttons get when the phone is sideways, leaving the splat the rest. */
const SIDE_COLUMN_WIDTH = 420;
export const TOP_BAR_HEIGHT = 44;

/**
 * The live sample room, slowly turning, in the page's colour so its edges dissolve into the stage's fades.
 * Generated on the device, so there is nothing to download. With `assemble`, it condenses out of a swirl of
 * sparks the first time it appears.
 */
export const useSampleSplat = ({
    assemble = false,
}: { assemble?: boolean } = {}) => {
    const [view] = useState(() => {
        const splat = new SplatView();
        splat.autoRotate = true;
        splat.sceneBackground = colors.background;
        return splat;
    });
    useEffect(() => {
        if (assemble) {
            view.assemble();
        }
        view.showSample();
        // Only on the first appearance: later changes to `assemble` replay nothing.
    }, [view]);
    return view;
};

/**
 * A full-screen live splat with text and buttons over it: `top` in a bar under the status bar, `children` anchored
 * at the bottom. Upright the splat stops short of the bottom, so it sits above the text instead of behind it;
 * sideways the text takes a column on the left. Each fade turns solid exactly at the splat's edge, so it never
 * shows a hard line. A drag anywhere not on a control turns the splat.
 */
export const SplatStage = ({
    splatView,
    top,
    children,
}: {
    splatView: SplatView;
    top?: ReactNode;
    children: ReactNode;
}) => {
    const screen = useScreenSize();
    const insets = useSafeAreaInsets();
    const landscape = screen.width > screen.height;
    const splatBottom = landscape ? 0 : screen.height * 0.28;
    const splatLeft = landscape ? insets.left + 160 : 0;

    return (
        <View style={{ background: colors.background }} layout={{ flex: 1 }}>
            <SplatViewHost
                splatView={splatView}
                layout={{
                    position: "absolute",
                    top: 0,
                    right: 0,
                    bottom: splatBottom,
                    left: splatLeft,
                }}
            />
            <View
                isUserInteractionEnabled={false}
                style={{ background: theme.gradients.scrimTop }}
                layout={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    height: insets.top + 96,
                }}
            />
            <View
                isUserInteractionEnabled={false}
                style={{
                    background: landscape
                        ? theme.gradients.scrimSide
                        : theme.gradients.scrimBottom,
                }}
                layout={
                    landscape
                        ? {
                              position: "absolute",
                              top: 0,
                              bottom: 0,
                              left: splatLeft,
                              width: 400,
                          }
                        : {
                              position: "absolute",
                              left: 0,
                              right: 0,
                              bottom: splatBottom,
                              height: screen.height * 0.3,
                          }
                }
            />
            {top !== undefined && (
                <View
                    layout={{
                        position: "absolute",
                        top: insets.top + 8,
                        left: insets.left + 12,
                        right: insets.right + 12,
                        height: TOP_BAR_HEIGHT,
                        flexDirection: "row",
                        alignItems: "center",
                    }}
                >
                    {top}
                </View>
            )}
            <View
                layout={{
                    position: "absolute",
                    left: 0,
                    bottom: 0,
                    width: landscape
                        ? insets.left + SIDE_COLUMN_WIDTH
                        : screen.width,
                    paddingLeft: insets.left + 24,
                    paddingRight: landscape ? 0 : insets.right + 24,
                    paddingBottom: Math.max(insets.bottom, 16) + 8,
                }}
            >
                {children}
            </View>
        </View>
    );
};
