import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { BlurDrawer } from "@/components/BlurDrawer";
import { Wordmark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Pressable } from "@/components/Pressable";
import {
    SplatStage,
    TOP_BAR_HEIGHT,
    useSampleSplat,
} from "@/components/SplatStage";
import { useScreenSize } from "@/components/useIsLandscape";
import { useSession } from "@/auth/useSession";
import { useCameraAvailable } from "@/cameras";
import { AppMenu } from "@/features/Menu/AppMenu";
import { useRootNavigation } from "@/navigation/types";
import { theme } from "@/theme";

const { colors } = theme;

export const MenuScreen = () => {
    const navigation = useRootNavigation();
    const cameraAvailable = useCameraAvailable();
    const { email, error } = useSession();
    const [menuOpen, setMenuOpen] = useState(false);
    const screen = useScreenSize();
    const landscape = screen.width > screen.height;
    // Sideways on a small phone, the hint pill would push the buttons up under the top bar.
    const short = screen.height < 420;
    const showcase = useSampleSplat();

    return (
        <BlurDrawer
            open={menuOpen}
            onOpenChange={setMenuOpen}
            drawer={
                <AppMenu
                    cameraAvailable={cameraAvailable}
                    onClose={() => setMenuOpen(false)}
                />
            }
        >
            <SplatStage
                splatView={showcase}
                top={
                    <>
                        <MenuButton onPress={() => setMenuOpen(true)} />
                        {/* Centred upright; sideways it heads the text column, beside the menu button. */}
                        <View
                            isUserInteractionEnabled={false}
                            layout={{
                                flex: landscape ? undefined : 1,
                                marginLeft: 12,
                                marginRight: landscape
                                    ? 0
                                    : 12 + TOP_BAR_HEIGHT,
                                alignItems: "center",
                            }}
                        >
                            <Wordmark size={18} />
                        </View>
                    </>
                }
            >
                {!short && <LiveHint />}
                <Text
                    color={colors.text}
                    fontSize={landscape ? 32 : 36}
                    fontWeight="bold"
                    // Fits on one line on most phones but wraps on narrow ones, so it keeps the wrapping renderer.
                    iosRenderer="label"
                    layout={{ marginTop: 14 }}
                >
                    Capture your world.
                </Text>
                <Text
                    color={colors.textMuted}
                    fontSize={16}
                    lineHeight={24}
                    layout={{ marginTop: 10, marginBottom: 28 }}
                    iosRenderer="label"
                >
                    Record a slow scan or take photos as you move around your
                    subject, and walk through it in 3D.
                </Text>
                {cameraAvailable ? (
                    <>
                        <Button
                            title="Start a capture"
                            onPress={() => navigation.navigate("Scan")}
                        />
                        <View layout={{ flexDirection: "row", marginTop: 12 }}>
                            <View layout={{ flex: 1, marginRight: 6 }}>
                                <Button
                                    title="Your scans"
                                    variant="secondary"
                                    onPress={() => navigation.navigate("Scans")}
                                />
                            </View>
                            <View layout={{ flex: 1, marginLeft: 6 }}>
                                <Button
                                    title="Your photos"
                                    variant="secondary"
                                    onPress={() =>
                                        navigation.navigate("Photos")
                                    }
                                />
                            </View>
                        </View>
                    </>
                ) : (
                    <Text color={colors.textMuted} iosRenderer="label">
                        Camera capture is currently available on iOS.
                    </Text>
                )}
                {error !== undefined && email !== undefined && (
                    <Text
                        color={colors.dangerText}
                        fontSize={13}
                        layout={{ marginTop: 16 }}
                        iosRenderer="label"
                    >
                        {error}
                    </Text>
                )}
            </SplatStage>
        </BlurDrawer>
    );
};

/** A small pill saying the splat above is live and can be turned, so it reads as more than a picture. */
const LiveHint = () => (
    <View
        isUserInteractionEnabled={false}
        style={{
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: theme.radii.pill,
        }}
        layout={{
            alignSelf: "flex-start",
            flexDirection: "row",
            alignItems: "center",
            borderWidth: 1,
            paddingVertical: 6,
            paddingHorizontal: 10,
        }}
    >
        <View
            style={{ background: colors.accent, cornerRadius: 3 }}
            layout={{ width: 6, height: 6, marginRight: 8 }}
        />
        <Text
            color={colors.textMuted}
            fontSize={12}
            fontWeight="medium"
            numberOfLines={1}
            iosRenderer="core-text"
        >
            Live scene · drag to explore
        </Text>
    </View>
);

const MENU_BUTTON_SIZE = TOP_BAR_HEIGHT;

/** Three bars on a translucent circle over the splat, at the top left where the drawer comes from. */
const MenuButton = ({ onPress }: { onPress: () => void }) => (
    <Pressable
        onPress={onPress}
        style={{
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: MENU_BUTTON_SIZE / 2,
        }}
        layout={{
            width: MENU_BUTTON_SIZE,
            height: MENU_BUTTON_SIZE,
            borderWidth: 1,
            alignItems: "center",
            justifyContent: "center",
        }}
    >
        {[0, 1, 2].map((bar) => (
            <View
                key={bar}
                style={{ background: colors.text, cornerRadius: 1 }}
                layout={{ width: 18, height: 2, marginVertical: 2 }}
            />
        ))}
    </Pressable>
);
