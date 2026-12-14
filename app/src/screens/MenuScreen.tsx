import { useEffect, useState } from "react";
import { Image, Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { SplatView, SplatViewHost } from "app-splatview";
import { Wordmark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { ScrollPage } from "@/components/ScrollPage";
import { useScreenSize } from "@/components/useIsLandscape";
import { signOut } from "@/auth/session";
import { useSession } from "@/auth/useSession";
import { useCameraAvailable } from "@/cameras";
import { useRemoteImage } from "@/features/Scans/ScansList/ScanThumbnail";
import { useRootNavigation } from "@/navigation/types";
import { theme } from "@/theme";

const { colors } = theme;

export const MenuScreen = () => {
    const navigation = useRootNavigation();
    const cameraAvailable = useCameraAvailable();
    const { email, picture, busy, error } = useSession();
    const screen = useScreenSize();
    const insets = useSafeAreaInsets();
    // The splat runs edge to edge and up under the status bar. Sideways it nearly fills the screen with the
    // wordmark peeking below it, so it is clear the page scrolls on to the buttons; upright it leaves room
    // for them.
    const splatHeight =
        screen.width > screen.height
            ? Math.max(200, screen.height - insets.bottom - 56)
            : insets.top + 340;
    // A live, slowly turning splat of a little studio room, generated on the device: nothing to download.
    const [showcase] = useState(() => {
        const view = new SplatView();
        view.autoRotate = true;
        // A little lighter than the page for now, so the splat's edges are visible while tuning the layout.
        view.sceneBackground = colors.surface;
        return view;
    });
    useEffect(() => {
        showcase.showSample();
    }, [showcase]);

    return (
        <View style={{ background: colors.background }} layout={{ flex: 1 }}>
            <ScrollPage
                paddingHorizontal={0}
                paddingTop={0}
                paddingBottom={insets.bottom + 24}
            >
                {/* A fixed height, since nothing below it can stretch inside a scroll view. A drag on the
                    splat turns it; a drag anywhere else scrolls the page. */}
                <SplatViewHost
                    splatView={showcase}
                    layout={{ height: splatHeight }}
                />
                <View
                    layout={{
                        paddingTop: 8,
                        paddingLeft: insets.left + 24,
                        paddingRight: insets.right + 24,
                    }}
                >
                    <Wordmark size={36} showMark={false} />
                    <Text
                        color={colors.text}
                        fontSize={34}
                        fontWeight="bold"
                        // Fits on one line on most phones but wraps on narrow ones, so it keeps the wrapping renderer.
                        iosRenderer="label"
                        layout={{ marginTop: 16 }}
                    >
                        Capture your world.
                    </Text>
                    <Text
                        color={colors.textMuted}
                        fontSize={16}
                        lineHeight={24}
                        layout={{ marginTop: 12, marginBottom: 28 }}
                        iosRenderer="label"
                    >
                        Record a slow scan or take photos as you move around
                        your subject.
                    </Text>
                    {cameraAvailable ? (
                        <>
                            <Button
                                title="Capture"
                                onPress={() => navigation.navigate("Scan")}
                            />
                            <View layout={{ marginTop: 12 }}>
                                <Button
                                    title="Your scans"
                                    variant="secondary"
                                    onPress={() => navigation.navigate("Scans")}
                                />
                            </View>
                            <View layout={{ marginTop: 12 }}>
                                <Button
                                    title="Your photos"
                                    variant="secondary"
                                    onPress={() =>
                                        navigation.navigate("Photos")
                                    }
                                />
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
                    {email !== undefined && (
                        <View
                            layout={{
                                marginTop: 24,
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "space-between",
                            }}
                        >
                            <ProfilePhoto url={picture} />
                            <Text
                                color={colors.textSubtle}
                                fontSize={13}
                                layout={{ flex: 1, marginRight: 12 }}
                                numberOfLines={1}
                                iosRenderer="core-text"
                            >
                                {`Signed in as ${email}`}
                            </Text>
                            <Button
                                title={busy ? "Signing out…" : "Sign out"}
                                variant="secondary"
                                disabled={busy}
                                onPress={() => void signOut()}
                            />
                        </View>
                    )}
                </View>
            </ScrollPage>
        </View>
    );
};

const PHOTO_SIZE = 32;

/** The Google account's photo beside "Signed in as", downloaded once; nothing shows until it arrives or without one. */
const ProfilePhoto = ({ url }: { url: string | undefined }) => {
    const photo = useRemoteImage(`profile:${url ?? ""}`, url);
    if (!photo) {
        return null;
    }
    return (
        <View
            style={{ cornerRadius: PHOTO_SIZE / 2, background: colors.surfaceRaised }}
            layout={{ width: PHOTO_SIZE, height: PHOTO_SIZE, overflow: "hidden", marginRight: 10 }}
        >
            <Image
                image={photo}
                resizeMode="cover"
                isUserInteractionEnabled={false}
                layout={{ width: PHOTO_SIZE, height: PHOTO_SIZE }}
            />
        </View>
    );
};
