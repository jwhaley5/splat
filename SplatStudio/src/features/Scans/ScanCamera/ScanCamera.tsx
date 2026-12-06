import { CameraHost } from "app-camera";
import { Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { CaptureButton } from "@/components/Camera/CaptureButton";
import { CloseButton } from "@/components/Camera/CloseButton";
import { useScanCamera } from "@/cameras";
import { useRootNavigation } from "@/navigation/types";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import { useScanRecorder } from "../api/useScanRecorder";
import { TrackingHint } from "./TrackingHint";

const { colors } = theme;

export const ScanCamera = () => {
    const camera = useScanCamera();
    const navigation = useRootNavigation();
    const insets = useSafeAreaInsets();
    const { phase, tracking, problem, start, finish } = useScanRecorder();

    const recording = phase === "recording";
    const busy = phase === "starting" || recording || phase === "saving";
    const bottom = insets.bottom + 28;

    return (
        <View {...styles.screen}>
            <CameraHost camera={camera} layout={{ flex: 1 }} />
            {recording && (
                <View
                    isUserInteractionEnabled={false}
                    layout={{ ...styles.hint.layout, top: insets.top + 14 }}
                >
                    <TrackingHint tracking={tracking} />
                </View>
            )}
            {!busy && (
                <View
                    layout={{
                        position: "absolute",
                        top: insets.top + 8,
                        left: 16,
                    }}
                >
                    <CloseButton onPress={() => navigation.goBack()} />
                </View>
            )}
            {problem !== "" && (
                <View
                    isUserInteractionEnabled={false}
                    style={styles.problem.style}
                    layout={{ ...styles.problem.layout, bottom: bottom + 100 }}
                >
                    <Text
                        color={colors.dangerText}
                        fontSize={14}
                        lineHeight={20}
                    >
                        {problem}
                    </Text>
                </View>
            )}
            <View layout={{ ...styles.controls.layout, bottom }}>
                <CaptureButton
                    mode="record"
                    active={recording}
                    disabled={phase === "starting" || phase === "saving"}
                    onPress={recording ? finish : start}
                />
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    screen: {
        style: { background: "#000000" },
        layout: { flex: 1 },
    },
    hint: {
        layout: {
            position: "absolute",
            left: 0,
            right: 0,
            alignItems: "center",
        },
    },
    problem: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: theme.radii.md,
        },
        layout: {
            position: "absolute",
            left: 24,
            right: 24,
            padding: 14,
            borderWidth: 1,
        },
    },
    controls: {
        layout: {
            position: "absolute",
            left: 0,
            right: 0,
            alignItems: "center",
        },
    },
});
