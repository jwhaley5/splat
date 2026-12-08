import { CameraHost } from "app-camera";
import { Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { CaptureButton } from "@/components/Camera/CaptureButton";
import { CloseButton } from "@/components/Camera/CloseButton";
import { SegmentedControl } from "@/components/Camera/SegmentedControl";
import { StatusPill } from "@/components/Camera/StatusPill";
import { useCamera } from "@/cameras";
import { useIsLandscape } from "@/components/useIsLandscape";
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

const UNSETTLED_TRACKING = new Set(["initializing", "relocalizing", "notAvailable"]);

const floorPlanOptions: { value: "off" | "on"; label: string }[] = [
    { value: "off", label: "Splat only" },
    { value: "on", label: "+ Floor plan" },
];

// What the choice does, in one or two lines under it.
const FLOOR_PLAN_NOTE = {
    on: "RoomPlan also maps the walls, doors, windows and furniture with LiDAR, in the same space as the splat. Uses more battery.",
    off: "Records the video and camera path for the splat only. Turn on to also map a floor plan with LiDAR.",
};

export const ScanCamera = () => {
    const camera = useCamera();
    const navigation = useRootNavigation();
    const insets = useSafeAreaInsets();
    const status = useCameraStatus(camera);
    const {
        kind,
        source,
        lens,
        lensAvailable,
        floorPlanAvailable,
        floorPlan,
        setFloorPlan,
        setKind,
        setSource,
        setLens,
    } = useCaptureMode(camera);
    const { phase, tracking, failure, start, finish } = useScanRecorder(camera);

    const photo = kind === "photo";
    const plainCamera = photo || source === "camera";
    const recording = phase === "recording";
    const busy = phase === "starting" || recording || phase === "saving";
    const cameraProblem = isCameraProblem(status) ? status : "";
    const problem = photo
        ? cameraProblem
        : failure || (phase === "idle" ? cameraProblem : "");
    // An ARKit scan waits for tracking to settle: frames recorded while ARKit initialises have no usable pose, and the
    // world can re-anchor in the first seconds (a 1.9 m jump in the first scan with RoomPlan, 2026-12-07). The
    // "Hold steady…" hint already says why. Quality hints (blurry, too dark) only advise.
    const trackingSettling =
        !plainCamera && !recording && UNSETTLED_TRACKING.has(tracking);
    const unavailable =
        status === STARTING ||
        status === TAKING_PHOTO ||
        phase === "starting" ||
        phase === "saving" ||
        trackingSettling;
    const landscape = useIsLandscape();
    const startRecording = () =>
        void start(
            source === "camera" && lens === "ultraWide" ? "0.5x" : undefined,
        );

    // The controls live in one rail on the right edge in every orientation, so they stay under the right thumb
    // when the phone is held sideways, which is how scans come out best.
    return (
        <View {...styles.screen}>
            <CameraHost camera={camera} layout={{ flex: 1 }} />
            <View
                isUserInteractionEnabled={false}
                layout={{
                    ...styles.hint.layout,
                    top: insets.top + 12,
                    left: insets.left + 72,
                    right: insets.right + 120,
                }}
            >
                {photo && !problem && status !== STARTING && (
                    <StatusPill label={status} />
                )}
                {/* Light can be fixed before recording starts, so that hint shows early, and so does "Hold steady…" while
                    Record waits for tracking; the rest only while recording. */}
                {!photo &&
                    source === "arkit" &&
                    (recording || tracking === "tooDark" || trackingSettling) && (
                        <TrackingHint tracking={tracking} />
                    )}
            </View>
            {!photo && !landscape && !busy && problem === "" && (
                // Bottom-left, clear of the close button and the right rail, and free to wrap on narrow phones.
                <View
                    isUserInteractionEnabled={false}
                    layout={{
                        position: "absolute",
                        left: insets.left + 16,
                        right: insets.right + 120,
                        bottom: insets.bottom + 16,
                        alignItems: "flex-start",
                    }}
                >
                    <StatusPill
                        label="Turn your phone sideways for a better scan"
                        tone="busy"
                    />
                </View>
            )}
            {!busy && (
                <View
                    layout={{
                        position: "absolute",
                        top: insets.top + 8,
                        left: insets.left + 16,
                    }}
                >
                    <CloseButton onPress={() => navigation.goBack()} />
                </View>
            )}
            {problem !== "" && (
                <View
                    isUserInteractionEnabled={false}
                    style={styles.problem.style}
                    layout={{
                        ...styles.problem.layout,
                        left: insets.left + 16,
                        right: insets.right + 120,
                        bottom: insets.bottom + 16,
                    }}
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
            <View
                layout={{
                    ...styles.rail.layout,
                    top: insets.top + 8,
                    bottom: insets.bottom + 16,
                    right: insets.right + 16,
                }}
            >
                <View layout={{ alignItems: "flex-end" }}>
                    {!busy && !photo && (
                        <SegmentedControl
                            options={sources}
                            value={source}
                            onChange={setSource}
                        />
                    )}
                    {!busy && plainCamera && lensAvailable && (
                        <View layout={{ marginTop: photo ? 0 : 8 }}>
                            <SegmentedControl
                                options={lenses}
                                value={lens}
                                onChange={setLens}
                            />
                        </View>
                    )}
                    {!busy && !photo && source === "arkit" && floorPlanAvailable && (
                        <View layout={{ marginTop: 8, alignItems: "flex-end" }}>
                            <SegmentedControl
                                options={floorPlanOptions}
                                value={floorPlan ? "on" : "off"}
                                onChange={(value) => setFloorPlan(value === "on")}
                            />
                            <View
                                isUserInteractionEnabled={false}
                                style={styles.note.style}
                                layout={styles.note.layout}
                            >
                                <Text color={colors.textMuted} fontSize={12} lineHeight={16}>
                                    {floorPlan ? FLOOR_PLAN_NOTE.on : FLOOR_PLAN_NOTE.off}
                                </Text>
                            </View>
                        </View>
                    )}
                </View>
                <CaptureButton
                    mode={photo ? "photo" : "record"}
                    active={recording}
                    disabled={unavailable}
                    onPress={
                        photo
                            ? () => camera.capture()
                            : recording
                              ? finish
                              : startRecording
                    }
                />
                <View layout={{ alignItems: "flex-end", minHeight: 36 }}>
                    {!busy && (
                        <SegmentedControl
                            options={kinds}
                            value={kind}
                            onChange={setKind}
                        />
                    )}
                </View>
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
            padding: 14,
            borderWidth: 1,
        },
    },
    // The floor plan explanation: the same dark panel as other messages over the camera, narrow enough for the rail.
    note: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: theme.radii.sm,
        },
        layout: {
            marginTop: 6,
            maxWidth: 220,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderWidth: 1,
        },
    },
    rail: {
        layout: {
            position: "absolute",
            alignItems: "flex-end",
            justifyContent: "space-between",
        },
    },
});
