import { Text, View } from "nitro-ui-renderer";
import { SplatArt, Wordmark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { ScreenView } from "@/components/ScreenView";
import { useCameraAvailable } from "@/cameras";
import { useRootNavigation } from "@/navigation/types";
import { theme } from "@/theme";

const { colors } = theme;

export const MenuScreen = () => {
    const navigation = useRootNavigation();
    const cameraAvailable = useCameraAvailable();

    const randomSplats = {};
    return (
        <ScreenView>
            <View
                layout={{
                    flex: 1,
                    paddingHorizontal: 24,
                    justifyContent: "center",
                }}
            >
                <View layout={{ alignItems: "center", marginBottom: 4 }}>
                    <View layout={{ position: "absolute", top: 10, right: 20 }}>
                        <SplatArt size={100} />
                    </View>
                    <SplatArt size={220} />
                </View>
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
                <Text
                    color={colors.textSubtle}
                    fontSize={13}
                    layout={{ marginTop: 18 }}
                >
                    Captures stay on this device. Splat creation is coming
                    later.
                </Text>
            </View>
        </ScreenView>
    );
};
