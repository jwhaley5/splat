import { CameraHost } from "app-camera";
import { Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { CaptureButton } from "@/components/Camera/CaptureButton";
import { CloseButton } from "@/components/Camera/CloseButton";
import { SegmentedControl } from "@/components/Camera/SegmentedControl";
import { StatusPill } from "@/components/Camera/StatusPill";
import { useCamera } from "@/cameras";
import { useRootNavigation } from "@/navigation/types";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import {
    isCameraProblem,
    STARTING,
    TAKING_PHOTO,
    useCameraStatus,
} from "../api/useCameraStatus";
import { useCaptureMode } from "../api/useCaptureMode";
import { useScanRecorder } from "../api/useScanRecorder";
import type { CaptureKind, CaptureSource, ScanLens } from "../types";
import { TrackingHint } from "./TrackingHint";

const { colors } = theme;

const kinds: { value: CaptureKind; label: string }[] = [
    { value: "photo", label: "Photo" },
    { value: "scan", label: "Scan" },
];

const sources: { value: CaptureSource; label: string }[] = [
    { value: "arkit", label: "ARKit" },
    { value: "camera", label: "Camera" },
];

const lenses: { value: ScanLens; label: string }[] = [
    { value: "wide", label: "1x" },
    { value: "ultraWide", label: "0.5x" },
];

export const ScanCamera = () => {
    const camera = useCamera();
    const navigation = useRootNavigation();
    const insets = useSafeAreaInsets();
    const status = useCameraStatus(camera);
    const { kind, source, lens, lensAvailable, setKind, setSource, setLens } =
        useCaptureMode(camera);
    const { phase, tracking, failure, start, finish } = useScanRecorder(camera);

    const photo = kind === "photo";
    const plainCamera = photo || source === "camera";
    const recording = phase === "recording";
    const busy = phase === "starting" || recording || phase === "saving";
    const cameraProblem = isCameraProblem(status) ? status : "";
    const problem = photo
        ? cameraProblem
        : failure || (phase === "idle" ? cameraProblem : "");
    const unavailable =
        status === STARTING ||
        status === TAKING_PHOTO ||
        phase === "starting" ||
        phase === "saving";
    const bottom = insets.bottom + 28;

    return (
        <View {...styles.screen}>
            <CameraHost camera={camera} layout={{ flex: 1 }} />
            <View
                isUserInteractionEnabled={false}
                layout={{ ...styles.hint.layout, top: insets.top + 64 }}
            >
                {photo && !problem && status !== STARTING && (
                    <StatusPill label={status} />
                )}
                {!photo && source === "arkit" && recording && (
                    <TrackingHint tracking={tracking} />
                )}
            </View>
            {!busy && (
                <>
                    <View
                        layout={{
                            position: "absolute",
                            top: insets.top + 8,
                            left: 16,
                        }}
                    >
                        <CloseButton onPress={() => navigation.goBack()} />
                    </View>
                    {(!photo || lensAvailable) && (
                        <View
                            layout={{
                                position: "absolute",
                                top: insets.top + 8,
                                right: 16,
                                alignItems: "flex-end",
                            }}
                        >
                            {!photo && (
                                <SegmentedControl
                                    options={sources}
                                    value={source}
                                    onChange={setSource}
                                />
                            )}
                            {plainCamera && lensAvailable && (
                                <View layout={{ marginTop: photo ? 0 : 8 }}>
                                    <SegmentedControl
                                        options={lenses}
                                        value={lens}
                                        onChange={setLens}
                                    />
                                </View>
                            )}
                        </View>
                    )}
                </>
            )}
            {problem !== "" && (
                <View
                    isUserInteractionEnabled={false}
                    style={styles.problem.style}
                    layout={{ ...styles.problem.layout, bottom: bottom + 160 }}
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
                {!busy && (
                    <View layout={{ marginBottom: 18 }}>
                        <SegmentedControl
                            options={kinds}
                            value={kind}
                            onChange={setKind}
                        />
                    </View>
                )}
                <CaptureButton
                    mode={photo ? "photo" : "record"}
                    active={recording}
                    disabled={unavailable}
                    onPress={
                        photo
                            ? () => camera.capture()
                            : recording
                              ? finish
                              : () =>
                                    void start(
                                        source === "camera" &&
                                            lens === "ultraWide"
                                            ? "0.5x"
                                            : undefined,
                                    )
                    }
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
