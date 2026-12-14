import { useEffect, useState } from "react";
import { CameraHost } from "app-camera";
import { Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { CaptureButton } from "@/components/Camera/CaptureButton";
import { CloseButton } from "@/components/Camera/CloseButton";
import { SegmentedControl } from "@/components/Camera/SegmentedControl";
import { StatusPill } from "@/components/Camera/StatusPill";
import { Button } from "@/components/Button";
import { Pressable } from "@/components/Pressable";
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
import { useRoomScan } from "../api/useRoomScan";
import { useScanRecorder } from "../api/useScanRecorder";
import type { CaptureKind, CaptureSource, ScanLens } from "../types";
import { chooseNotice, trackingHint } from "./hints";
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

const UNSETTLED_TRACKING = new Set([
    "initializing",
    "relocalizing",
    "notAvailable",
]);

const floorPlanOptions: { value: "off" | "on"; label: string }[] = [
    { value: "off", label: "Splat only" },
    { value: "on", label: "+ Floor plan" },
];

// What the choice does, in one or two lines. Shown when the choice is first turned on, then from the info button.
const FLOOR_PLAN_NOTE = {
    on: "RoomPlan also maps the walls, doors, windows and furniture with LiDAR, in the same space as the splat. Uses more battery.",
    off: "Records the video and camera path for the splat only. Turn on to also map a floor plan with LiDAR.",
};

const NOTE_MILLISECONDS = 10000;

// What the Room choice does, shown in place of the camera status while it is selected.
const ROOM_HINT = "Maps the room with Apple's guide. No video is recorded.";

// Remembered for this run of the app, as the capture mode is (useCaptureMode), so the explanation is not repeated
// each time the scan screen opens.
let floorPlanNoteSeen = false;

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
    const { phase, tracking, failure, offerError, start, finish, mapNow, notNow } =
        useScanRecorder(camera);
    const roomScan = useRoomScan(camera);
    const [noteOpen, setNoteOpen] = useState(false);

    useEffect(() => {
        const timer = noteOpen
            ? setTimeout(() => setNoteOpen(false), NOTE_MILLISECONDS)
            : undefined;
        return () => clearTimeout(timer);
    }, [noteOpen]);

    const photo = kind === "photo";
    const room = kind === "room";
    const scanKind = kind === "scan";
    // Room scans use the plain camera's preview, not ARKit's, so they count as plain for the tracking hints.
    const plainCamera = photo || room || (scanKind && source === "camera");
    const recording = phase === "recording";
    // The floor-plan question and the pass itself hold the screen like a recording does: nothing else can start.
    const offering = phase === "offer";
    const mapping = phase === "mapping";
    const roomBusy =
        roomScan.phase === "mapping" || roomScan.phase === "saving";
    const busy =
        phase === "starting" ||
        recording ||
        phase === "saving" ||
        offering ||
        mapping ||
        roomBusy;
    const cameraProblem = isCameraProblem(status) ? status : "";
    const problem = room
        ? roomScan.failure || (roomScan.phase === "idle" ? cameraProblem : "")
        : photo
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
    const trackingText =
        scanKind &&
        source === "arkit" &&
        (recording || tracking === "tooDark" || trackingSettling)
            ? trackingHint(tracking)
            : undefined;
    const notice = chooseNotice({
        problem: problem !== "",
        photoStatus: (photo || room) && status !== STARTING,
        trackingText,
        sideways: scanKind && !landscape && !busy,
    });
    const startRecording = () =>
        void start(
            source === "camera" && lens === "ultraWide" ? "0.5x" : undefined,
        );
    const kindOptions = floorPlanAvailable
        ? [...kinds, { value: "room" as const, label: "Room" }]
        : kinds;
    const chooseFloorPlan = (value: "off" | "on") => {
        setFloorPlan(value === "on");
        if (value === "on" && !floorPlanNoteSeen) {
            floorPlanNoteSeen = true;
            setNoteOpen(true);
        }
    };

    // Two zones, so nothing can overlap. The top band holds the close button, one compact stack of mode controls
    // on the right, and then the single hint line, full width under them. The bottom rail holds only Record and the
    // Photo | Scan switch. The rail is sized by its own content, so the hint never sits over it.
    return (
        <View {...styles.screen}>
            <CameraHost camera={camera} layout={{ flex: 1 }} />
            <View
                layout={{
                    position: "absolute",
                    top: insets.top + 8,
                    left: insets.left + 16,
                    right: insets.right + 16,
                }}
            >
                <View
                    layout={{ flexDirection: "row", alignItems: "flex-start" }}
                >
                    {!busy && (
                        <CloseButton onPress={() => navigation.goBack()} />
                    )}
                    <View layout={{ flex: 1 }} />
                    <View layout={{ alignItems: "flex-end" }}>
                        {!busy && scanKind && (
                            <SegmentedControl
                                compact
                                options={sources}
                                value={source}
                                onChange={setSource}
                            />
                        )}
                        {!busy && plainCamera && !room && lensAvailable && (
                            <View layout={{ marginTop: photo ? 0 : 6 }}>
                                <SegmentedControl
                                    compact
                                    options={lenses}
                                    value={lens}
                                    onChange={setLens}
                                />
                            </View>
                        )}
                        {!busy &&
                            scanKind &&
                            source === "arkit" &&
                            floorPlanAvailable && (
                                <View
                                    layout={{
                                        marginTop: 6,
                                        alignItems: "flex-end",
                                    }}
                                >
                                    <View
                                        layout={{
                                            flexDirection: "row",
                                            alignItems: "center",
                                        }}
                                    >
                                        <SegmentedControl
                                            compact
                                            options={floorPlanOptions}
                                            value={floorPlan ? "on" : "off"}
                                            onChange={chooseFloorPlan}
                                        />
                                        <Pressable
                                            onPress={() =>
                                                setNoteOpen(!noteOpen)
                                            }
                                            style={styles.info.style}
                                            layout={styles.info.layout}
                                        >
                                            <Text
                                                color={colors.text}
                                                fontSize={13}
                                                fontWeight="semibold"
                                                numberOfLines={1}
                                                iosRenderer="core-text"
                                            >
                                                i
                                            </Text>
                                        </Pressable>
                                    </View>
                                    {noteOpen && (
                                        <View
                                            isUserInteractionEnabled={false}
                                            style={styles.note.style}
                                            layout={styles.note.layout}
                                        >
                                            <Text
                                                color={colors.textMuted}
                                                fontSize={12}
                                                lineHeight={16}
                                                iosRenderer="label"
                                            >
                                                {floorPlan
                                                    ? FLOOR_PLAN_NOTE.on
                                                    : FLOOR_PLAN_NOTE.off}
                                            </Text>
                                        </View>
                                    )}
                                </View>
                            )}
                    </View>
                </View>
                {notice !== null && (
                    <View
                        isUserInteractionEnabled={false}
                        layout={{ alignItems: "center", marginTop: 10 }}
                    >
                        {notice === "problem" && (
                            <View
                                style={styles.problem.style}
                                layout={styles.problem.layout}
                            >
                                <Text
                                    color={colors.dangerText}
                                    fontSize={14}
                                    lineHeight={20}
                                    iosRenderer="label"
                                >
                                    {problem}
                                </Text>
                            </View>
                        )}
                        {notice === "photoStatus" && (
                            <StatusPill label={room ? ROOM_HINT : status} />
                        )}
                        {notice === "tracking" && trackingText && (
                            <TrackingHint text={trackingText} />
                        )}
                        {notice === "sideways" && (
                            <StatusPill
                                label="Turn your phone sideways for a better scan"
                                tone="busy"
                            />
                        )}
                    </View>
                )}
            </View>
            {offering && (
                <View
                    layout={{
                        position: "absolute",
                        left: insets.left + 16,
                        right: insets.right + 16,
                        bottom: insets.bottom + 16,
                    }}
                >
                    <View
                        style={styles.offer.style}
                        layout={styles.offer.layout}
                    >
                        <Text
                            color={colors.text}
                            fontSize={16}
                            lineHeight={22}
                            fontWeight="semibold"
                            iosRenderer="label"
                        >
                            Scan saved. Map the floor plan now? About 30-60 s.
                        </Text>
                        {offerError !== "" && (
                            <Text
                                color={colors.dangerText}
                                fontSize={13}
                                lineHeight={18}
                                layout={{ marginTop: 8 }}
                                iosRenderer="label"
                            >
                                {offerError}
                            </Text>
                        )}
                        <View
                            layout={{ flexDirection: "row", marginTop: 14 }}
                        >
                            <View layout={{ flex: 1, marginRight: 8 }}>
                                <Button
                                    title="Not now"
                                    variant="secondary"
                                    onPress={notNow}
                                />
                            </View>
                            <View layout={{ flex: 1, marginLeft: 8 }}>
                                <Button title="Map now" onPress={mapNow} />
                            </View>
                        </View>
                    </View>
                </View>
            )}
            {!offering && !mapping && !roomBusy && (
                <View
                    layout={{
                        ...styles.rail.layout,
                        bottom: insets.bottom + 16,
                        right: insets.right + 16,
                    }}
                >
                    <CaptureButton
                        mode={photo ? "photo" : "record"}
                        active={recording}
                        disabled={unavailable}
                        onPress={
                            photo
                                ? () => camera.capture()
                                : room
                                  ? roomScan.start
                                  : recording
                                    ? finish
                                    : startRecording
                        }
                    />
                    <View
                        layout={{
                            alignItems: "flex-end",
                            minHeight: 36,
                            marginTop: 12,
                        }}
                    >
                        {!busy && (
                            <SegmentedControl
                                options={kindOptions}
                                value={kind}
                                onChange={setKind}
                            />
                        )}
                    </View>
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    screen: {
        style: { background: "#000000" },
        layout: { flex: 1 },
    },
    problem: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: theme.radii.md,
        },
        layout: {
            padding: 14,
            borderWidth: 1,
        },
    },
    // The floor plan explanation, under the floor plan row and right-aligned with it, as narrow as the stack.
    note: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: theme.radii.sm,
        },
        layout: {
            marginTop: 6,
            maxWidth: 240,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderWidth: 1,
        },
    },
    // The "i" next to the floor plan choice: the same height as its segments, so the stack stays even.
    info: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: 16,
        },
        layout: {
            width: 31,
            height: 31,
            marginLeft: 6,
            borderWidth: 1,
            alignItems: "center",
            justifyContent: "center",
        },
    },
    rail: {
        layout: {
            position: "absolute",
            alignItems: "flex-end",
        },
    },
    // The floor-plan question after a walk: one panel across the bottom, sized by its own text and buttons.
    offer: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: theme.radii.md,
        },
        layout: {
            padding: 16,
            borderWidth: 1,
        },
    },
});
