import { useEffect, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { SplatView, SplatViewHost } from "app-splatview";
import { Wordmark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { ScreenView } from "@/components/ScreenView";
import { signOut } from "@/auth/session";
import { useSession } from "@/auth/useSession";
import { useCameraAvailable } from "@/cameras";
import { useRootNavigation } from "@/navigation/types";
import { theme } from "@/theme";

const { colors } = theme;

export const MenuScreen = () => {
    const navigation = useRootNavigation();
    const cameraAvailable = useCameraAvailable();
    const { email, busy, error } = useSession();
    // A live, slowly turning splat generated on the device: nothing to download, new colours each launch.
    const [showcase] = useState(() => {
        const view = new SplatView();
        view.autoRotate = true;
        return view;
    });
    useEffect(() => {
        showcase.showSample();
    }, [showcase]);

    return (
        <ScreenView>
            <SplatViewHost
                splatView={showcase}
                layout={{ flex: 1, minHeight: 240 }}
            />
            <View
                layout={{
                    paddingHorizontal: 24,
                    paddingBottom: 16,
                }}
            >
                <Wordmark size={36} showMark={false} />
                <Text
                    color={colors.text}
                    fontSize={34}
                    fontWeight="bold"
                    layout={{ marginTop: 16 }}
                >
                    Capture your world.
                </Text>
                <Text
                    color={colors.textMuted}
                    fontSize={16}
                    lineHeight={24}
                    layout={{ marginTop: 12, marginBottom: 28 }}
                >
                    Record a slow scan or take photos as you move around your
                    subject.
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
                                onPress={() => navigation.navigate("Photos")}
                            />
                        </View>
                    </>
                ) : (
                    <Text color={colors.textMuted}>
                        Camera capture is currently available on iOS.
                    </Text>
                )}
                {error !== undefined && email !== undefined && (
                    <Text
                        color={colors.dangerText}
                        fontSize={13}
                        layout={{ marginTop: 16 }}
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
                        <Text
                            color={colors.textSubtle}
                            fontSize={13}
                            layout={{ flex: 1, marginRight: 12 }}
                            numberOfLines={1}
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
        </ScreenView>
    );
};
