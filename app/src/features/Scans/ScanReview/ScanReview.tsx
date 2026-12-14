import type { Camera } from "app-camera";
import {
    Image,
    Keyboard,
    Text,
    TextInput,
    useKeyboardInset,
    View,
} from "nitro-ui-renderer";
import { SplatArt } from "@/components/Brand";
import { Pressable } from "@/components/Pressable";
import { useRemoteImage } from "../ScansList/ScanThumbnail";
import { Button } from "@/components/Button";
import { ScrollPage } from "@/components/ScrollPage";
import { useScreenSize } from "@/components/useIsLandscape";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useCamera } from "@/cameras";
import { useRootNavigation } from "@/navigation/types";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import { getScanStore } from "../api/getScanStore";
import { useRemoteStatus } from "../api/remoteStatus";
import { fetchRemoteStatus } from "../api/scanApi";
import { StageTimeline } from "./StageTimeline";
import { renameScan } from "../api/renameScan";
import { renameCloudScan } from "../api/scanApi";
import { sendScan } from "../api/sendScan";
import { discardScan } from "../api/discardScan";
import { waitForRoom } from "../api/roomToSend";
import { canMapFloorPlan, onFloorPlanEnd } from "../api/floorPlan";
import { parseRoomCounts } from "../room";
import { useScan } from "../api/useScan";
import { parseDimensions } from "../library";
import {
    formatBytes,
    formatDate,
    formatDimensions,
    formatDuration,
    partialScanWarning,
    remoteLabel,
    splatCacheKey,
    storedBytes,
} from "../format";
import type { ScanDetails, SendState } from "../types";

const { colors } = theme;

export const ScanReview = ({ id }: { id: string }) => {
    const navigation = useRootNavigation();
    const { data, isLoading, isError, error } = useScan(id);
    const [renamed, setRenamed] = useState<string>();
    // Only picks the footer's label; ScrollPage moves the footer above the keyboard natively.
    const editing = useKeyboardInset() > 0;

    // The preview runs edge to edge at the top, like the opening page; the name and everything else sit in the box
    // below it. The native keyboard inset scrolls the name field into view while typing.
    return (
        <ScrollPage
            paddingHorizontal={0}
            paddingTop={0}
            footer={
                editing ? (
                    <Button
                        title="Done editing"
                        variant="secondary"
                        onPress={() => void Keyboard.dismiss()}
                    />
                ) : (
                    <Button
                        title="Done"
                        onPress={() => navigation.popToTop()}
                    />
                )
            }
        >
            {data ? (
                data.scan.kind === "room" ? (
                    <RoomStage
                        details={data}
                        nameHeader={
                            <ScanNameHeader details={data} onRenamed={setRenamed} />
                        }
                    />
                ) : (
                    <ReviewStage
                        details={data}
                        title={renamed ?? data.scan.name}
                        nameHeader={
                            <ScanNameHeader details={data} onRenamed={setRenamed} />
                        }
                    />
                )
            ) : (
                <View {...styles.stage}>
                    {isLoading && (
                        <Text
                            color={colors.textMuted}
                            numberOfLines={1}
                            iosRenderer="core-text"
                        >
                            Loading scan…
                        </Text>
                    )}
                    {isError && (
                        <Text
                            color={colors.textMuted}
                            fontSize={16}
                            iosRenderer="label"
                        >
                            {String(
                                error instanceof Error ? error.message : error,
                            )}
                        </Text>
                    )}
                </View>
            )}
        </ScrollPage>
    );
};

const ReviewStage = ({
    details,
    title,
    nameHeader,
}: {
    details: ScanDetails;
    title: string;
    nameHeader: ReactNode;
}) => {
    const camera = useCamera();
    const navigation = useRootNavigation();
    const [error, setError] = useState("");
    const { scan, available, cloudOnly } = details;
    // The send state is kept here so the screen changes at once when Send is tapped; the store has the same value.
    const [sendState, setSendState] = useState<SendState>(scan.send_state);
    const [confirming, setConfirming] = useState(false);
    const held =
        !cloudOnly && scan.status === "complete" && sendState === "held";
    const inCloud = (available && !held) || cloudOnly;
    const remote = useRemoteStatus(scan);
    const dimensions =
        remote.dimensions ?? parseDimensions(details.dimensions_json);
    const dimensionsText = formatDimensions(dimensions);
    // The cloud job's picture of the splat, with the artwork until it arrives or when there is none.
    const preview = useRemoteImage(
        `${scan.id}:preview:${remote.updatedAt ?? ""}`,
        remote.previewUrl,
    );
    const screen = useScreenSize();
    const heroHeight =
        screen.width > screen.height
            ? Math.round(screen.height * 0.6)
            : Math.round(screen.width * 0.8);
    const canRetry =
        available &&
        sendState === "sending" &&
        remote.state === "upload_failed";
    const stored = useMemo(
        () => (held ? readStored(camera, scan.relative_path) : undefined),
        [camera, held, scan.relative_path],
    );
    const [room, setRoom] = useRoomSettled(camera, scan.relative_path, held);
    const [mapping, setMapping] = useState(false);
    // Only for a held scan whose walk is still in this camera session; otherwise the screen offers nothing extra.
    const mappable = useMemo(
        () => held && available && canMapFloorPlan(camera, scan.relative_path),
        [camera, held, available, scan.relative_path],
    );

    // The screen follows the send at once. A failed upload stays "sending" in the store, so Retry is shown.
    const send = () => {
        setConfirming(false);
        setSendState("sending");
        sendScan(camera, scan).then(
            () => setSendState("sent"),
            () => setSendState("sending"),
        );
    };

    // The pass saves its room before it reports, so the row can read the file as soon as the outcome arrives.
    const mapFloorPlan = () => {
        setError("");
        setMapping(true);
        camera.onFloorPlanEvent = onFloorPlanEnd(scan.id, () => {
            setMapping(false);
            setRoom(camera.roomExists(scan.relative_path) ? "included" : "none");
        });
        try {
            camera.startFloorPlanPass(scan.id, scan.relative_path);
        } catch (reason) {
            camera.onFloorPlanEvent = undefined;
            setMapping(false);
            setError(String(reason));
        }
    };

    const discard = async () => {
        setError("");
        try {
            await discardScan(camera, await getScanStore(), scan);
            navigation.popToTop();
        } catch (reason) {
            setError(String(reason));
        }
    };

    // Links in the cached status expire after an hour, so ask for fresh ones at the moment they are used.
    const withFreshLinks = async (
        use: (status: Awaited<ReturnType<typeof fetchRemoteStatus>>) => void,
    ) => {
        setError("");
        try {
            use(await fetchRemoteStatus(scan.id));
        } catch (reason) {
            setError(String(reason));
        }
    };

    const openViewer = (kind: "splat" | "draft") =>
        withFreshLinks((status) => {
            const url = kind === "splat" ? status.splatUrl : status.draftUrl;
            if (!url) {
                throw new Error("The splat is not available yet.");
            }
            navigation.navigate("Viewer", {
                url,
                cacheKey:
                    kind === "splat"
                        ? splatCacheKey(scan.id, status.updatedAt)
                        : `${scan.id}_draft${status.draftStep ?? splatCacheKey("", status.updatedAt)}`,
                title,
                dimensions,
            });
        });

    const openInEditor = () =>
        withFreshLinks((status) => {
            if (!status.splatUrl) {
                throw new Error("The splat is not available yet.");
            }
            // The link is private to you: it goes to the SuperSplat site because you asked to open the splat there.
            // SuperSplat decodes `load` twice (searchParams, then decodeURIComponent), so encode it twice; once
            // turns the signed link's %2B back into "+", which S3 reads as a space and rejects (400 InvalidToken).
            camera.openUrl(
                `https://superspl.at/editor?load=${encodeURIComponent(
                    encodeURIComponent(status.splatUrl),
                )}&filename=scene.ply`,
            );
        });

    const downloadSplat = () =>
        withFreshLinks((status) => {
            if (!status.splatUrl) {
                throw new Error("The splat is not available yet.");
            }
            camera.openUrl(status.splatUrl);
        });

    const openRecording = () => {
        try {
            camera.openRecording(scan.relative_path);
        } catch (reason) {
            setError(String(reason));
        }
    };

    return (
        <>
            {preview ? (
                <Pressable
                    onPress={() => void openViewer("splat")}
                    style={{ background: colors.surfaceRaised }}
                    layout={{ height: heroHeight, overflow: "hidden" }}
                >
                    <Image
                        image={preview}
                        resizeMode="cover"
                        isUserInteractionEnabled={false}
                        layout={{ width: "100%", height: "100%" }}
                    />
                </Pressable>
            ) : (
                <View
                    layout={{
                        height: Math.min(heroHeight, 240),
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <SplatArt size={160} opacity={0.9} />
                </View>
            )}
            <View {...styles.stage}>
                {nameHeader}
                <Text
                    color={colors.text}
                    fontSize={20}
                    fontWeight="semibold"
                    layout={{ marginTop: 12 }}
                    numberOfLines={1}
                    iosRenderer="core-text"
                >
                    {held
                        ? available
                            ? "Ready to send"
                            : "Recording unavailable"
                        : cloudOnly
                          ? "Stored in your cloud"
                          : available
                            ? "Scan recorded"
                            : "Recording unavailable"}
                </Text>
                <Text
                    color={colors.textMuted}
                    fontSize={14}
                    lineHeight={20}
                    layout={{ marginTop: 8, marginBottom: 20 }}
                    iosRenderer="label"
                >
                    {held
                        ? available
                            ? "Nothing has been uploaded. The scan stays on this phone until you send it or discard it."
                            : "The recording file is missing, so it cannot be sent. You can discard it."
                        : cloudOnly
                          ? "This scan was recorded on another device. You can view and save its splat here."
                          : available
                            ? "Your splat is built in the cloud once the scan has uploaded. You can also play back or share the recording."
                            : (scan.error ??
                              "The recording file is missing or the scan did not finish.")}
                </Text>
                {held && (
                    <>
                        <View {...styles.facts}>
                            <SummaryRow
                                label="Duration"
                                value={
                                    formatDuration(scan.duration_seconds) ||
                                    "Unknown"
                                }
                            />
                            <SummaryRow
                                label="Size on this phone"
                                value={
                                    stored && stored.bytes > 0
                                        ? formatBytes(stored.bytes)
                                        : "Unknown"
                                }
                            />
                            <SummaryRow
                                label="ARKit poses"
                                value={
                                    stored?.poses === undefined
                                        ? "Unknown"
                                        : stored.poses
                                          ? "Included"
                                          : "None (plain video)"
                                }
                            />
                            <SummaryRow
                                label="Floor plan room"
                                value={
                                    room === "checking"
                                        ? "Still building…"
                                        : room === "included"
                                          ? "Included"
                                          : "None"
                                }
                            />
                        </View>
                        {mappable && (
                            <View
                                layout={{
                                    alignSelf: "stretch",
                                    marginBottom: 10,
                                }}
                            >
                                <Button
                                    title="Map floor plan"
                                    variant="secondary"
                                    disabled={mapping}
                                    onPress={mapFloorPlan}
                                />
                            </View>
                        )}
                        <View
                            layout={{ alignSelf: "stretch", marginBottom: 10 }}
                        >
                            <Button
                                title="Send to cloud"
                                disabled={!available}
                                onPress={send}
                            />
                        </View>
                        {confirming ? (
                            <View {...styles.confirm}>
                                <Text
                                    color={colors.textMuted}
                                    fontSize={14}
                                    lineHeight={20}
                                    layout={{ marginBottom: 12 }}
                                    iosRenderer="label"
                                >
                                    Delete this recording from this phone?
                                    It cannot be recovered.
                                </Text>
                                <View
                                    layout={{
                                        alignSelf: "stretch",
                                        marginBottom: 10,
                                    }}
                                >
                                    <Button
                                        title="Delete recording"
                                        variant="danger"
                                        onPress={() => void discard()}
                                    />
                                </View>
                                <View layout={{ alignSelf: "stretch" }}>
                                    <Button
                                        title="Keep it"
                                        variant="secondary"
                                        onPress={() => setConfirming(false)}
                                    />
                                </View>
                            </View>
                        ) : (
                            <View layout={{ alignSelf: "stretch" }}>
                                <Button
                                    title="Discard"
                                    variant="secondary"
                                    onPress={() => setConfirming(true)}
                                />
                            </View>
                        )}
                    </>
                )}
                {inCloud && (
                    <>
                        <Text
                            color={
                                remote.state === "failed" ||
                                remote.state === "upload_failed"
                                    ? colors.dangerText
                                    : colors.accent
                            }
                            fontSize={15}
                            fontWeight="semibold"
                            layout={{ marginBottom: 12 }}
                            iosRenderer="label"
                        >
                            {remoteLabel(remote.state, remote.message)}
                        </Text>
                        <StageTimeline view={remote} />
                        {remote.state === "processing" && remote.draftUrl && (
                            <View
                                layout={{
                                    alignSelf: "stretch",
                                    marginBottom: 10,
                                }}
                            >
                                <Button
                                    title="View draft (still refining)"
                                    variant="secondary"
                                    onPress={() => void openViewer("draft")}
                                />
                            </View>
                        )}
                        {remote.state === "ready" &&
                            partialScanWarning(remote.registeredRatio) && (
                                <Text
                                    color={colors.dangerText}
                                    fontSize={14}
                                    lineHeight={20}
                                    layout={{ marginBottom: 12 }}
                                    iosRenderer="label"
                                >
                                    {partialScanWarning(remote.registeredRatio)}
                                </Text>
                            )}
                        {remote.state === "ready" && dimensionsText !== "" && (
                            <Text
                                color={colors.textMuted}
                                fontSize={14}
                                layout={{ marginBottom: 12 }}
                                numberOfLines={1}
                                iosRenderer="core-text"
                            >
                                {`Room size: ${dimensionsText}`}
                            </Text>
                        )}
                        {canRetry && (
                            <View
                                layout={{
                                    alignSelf: "stretch",
                                    marginBottom: 10,
                                }}
                            >
                                <Button title="Try sending again" onPress={send} />
                            </View>
                        )}
                        {remote.state === "ready" && remote.splatUrl && (
                            <>
                                <View
                                    layout={{
                                        alignSelf: "stretch",
                                        marginBottom: 10,
                                    }}
                                >
                                    <Button
                                        title="View splat"
                                        onPress={() => void openViewer("splat")}
                                    />
                                </View>
                                <View
                                    layout={{
                                        alignSelf: "stretch",
                                        marginBottom: 10,
                                    }}
                                >
                                    <Button
                                        title="Open in SuperSplat"
                                        variant="secondary"
                                        onPress={() => void openInEditor()}
                                    />
                                </View>
                                <View
                                    layout={{
                                        alignSelf: "stretch",
                                        marginBottom: 10,
                                    }}
                                >
                                    <Button
                                        title="Download .ply"
                                        variant="secondary"
                                        onPress={() => void downloadSplat()}
                                    />
                                </View>
                            </>
                        )}
                        {available && (
                            <View layout={{ alignSelf: "stretch" }}>
                                <Button
                                    title="Play / share recording"
                                    variant="secondary"
                                    onPress={openRecording}
                                />
                            </View>
                        )}
                    </>
                )}
                {error !== "" && (
                    <Text
                        color={colors.dangerText}
                        fontSize={13}
                        layout={{ marginTop: 8 }}
                        iosRenderer="label"
                    >
                        {error}
                    </Text>
                )}
            </View>
        </>
    );
};

/** A room-only scan: its room's counts and 3D model, kept on this phone. Rooms are not sent to the cloud yet. */
const RoomStage = ({
    details,
    nameHeader,
}: {
    details: ScanDetails;
    nameHeader: ReactNode;
}) => {
    const camera = useCamera();
    const navigation = useRootNavigation();
    const [error, setError] = useState("");
    const [confirming, setConfirming] = useState(false);
    const { scan, available } = details;
    const counts = useMemo(() => {
        try {
            return parseRoomCounts(camera.roomCounts(scan.relative_path));
        } catch {
            return undefined;
        }
    }, [camera, scan.relative_path]);
    const hasModel = useMemo(() => {
        try {
            return camera.roomModelExists(scan.relative_path);
        } catch {
            return false;
        }
    }, [camera, scan.relative_path]);

    const openModel = () => {
        setError("");
        try {
            camera.openRoomModel(scan.relative_path);
        } catch (reason) {
            setError(String(reason));
        }
    };

    const discard = async () => {
        setError("");
        try {
            await discardScan(camera, await getScanStore(), scan);
            navigation.popToTop();
        } catch (reason) {
            setError(String(reason));
        }
    };

    const count = (value: number | undefined) =>
        value === undefined ? "Unknown" : String(value);

    return (
        <View {...styles.stage}>
            {nameHeader}
            <Text
                color={colors.text}
                fontSize={20}
                fontWeight="semibold"
                layout={{ marginTop: 12 }}
                numberOfLines={1}
                iosRenderer="core-text"
            >
                {available ? "Room scan saved" : "Room file missing"}
            </Text>
            <Text
                color={colors.textMuted}
                fontSize={14}
                lineHeight={20}
                layout={{ marginTop: 8, marginBottom: 20 }}
                iosRenderer="label"
            >
                {available
                    ? "Saved on this phone: the walls and objects RoomPlan mapped, with no walk or splat."
                    : "The room file is missing, so there is nothing to open. You can discard it."}
            </Text>
            {available && (
                <View {...styles.facts}>
                    <SummaryRow label="Walls" value={count(counts?.walls)} />
                    <SummaryRow label="Doors" value={count(counts?.doors)} />
                    <SummaryRow label="Windows" value={count(counts?.windows)} />
                    <SummaryRow label="Objects" value={count(counts?.objects)} />
                </View>
            )}
            {available && hasModel && (
                <View layout={{ alignSelf: "stretch", marginBottom: 10 }}>
                    <Button
                        title="Open 3D model"
                        variant="secondary"
                        onPress={openModel}
                    />
                </View>
            )}
            {available && (
                <Text
                    color={colors.textSubtle}
                    fontSize={13}
                    lineHeight={18}
                    layout={{ alignSelf: "stretch", marginBottom: 12 }}
                    iosRenderer="label"
                >
                    Room scans are not sent to the cloud yet, so there is nothing to send.
                </Text>
            )}
            {confirming ? (
                <View {...styles.confirm}>
                    <Text
                        color={colors.textMuted}
                        fontSize={14}
                        lineHeight={20}
                        layout={{ marginBottom: 12 }}
                        iosRenderer="label"
                    >
                        Delete this room scan from this phone? It cannot be recovered.
                    </Text>
                    <View layout={{ alignSelf: "stretch", marginBottom: 10 }}>
                        <Button
                            title="Delete room scan"
                            variant="danger"
                            onPress={() => void discard()}
                        />
                    </View>
                    <View layout={{ alignSelf: "stretch" }}>
                        <Button
                            title="Keep it"
                            variant="secondary"
                            onPress={() => setConfirming(false)}
                        />
                    </View>
                </View>
            ) : (
                <View layout={{ alignSelf: "stretch" }}>
                    <Button
                        title="Discard"
                        variant="secondary"
                        onPress={() => setConfirming(true)}
                    />
                </View>
            )}
            {error !== "" && (
                <Text
                    color={colors.dangerText}
                    fontSize={13}
                    layout={{ marginTop: 8 }}
                    iosRenderer="label"
                >
                    {error}
                </Text>
            )}
        </View>
    );
};

/** What the native side says is stored for a recording. Unknown values stay undefined so the screen can say so. */
const readStored = (camera: Camera, relativePath: string) => {
    try {
        return {
            bytes: storedBytes(camera.fileSizes(relativePath)),
            poses: camera.posesExist(relativePath) as boolean | undefined,
        };
    } catch {
        return { bytes: 0, poses: undefined };
    }
};

/**
 * Whether a recording's floor plan room is in, read in the background so the screen never waits on RoomPlan.
 * "checking" until the pass settles it; a recording without a pass settles at once.
 */
const useRoomSettled = (camera: Camera, relativePath: string, held: boolean) => {
    const [room, setRoom] = useState<"checking" | "included" | "none">(
        "checking",
    );
    useEffect(() => {
        if (!held) {
            return;
        }
        let active = true;
        setRoom("checking");
        void waitForRoom(camera, relativePath).then(() => {
            if (active) {
                setRoom(camera.roomExists(relativePath) ? "included" : "none");
            }
        });
        return () => {
            active = false;
        };
    }, [camera, held, relativePath]);
    return [room, setRoom] as const;
};

const SummaryRow = ({ label, value }: { label: string; value: string }) => (
    <View {...styles.factRow}>
        <Text
            color={colors.textMuted}
            fontSize={14}
            numberOfLines={1}
            iosRenderer="core-text"
        >
            {label}
        </Text>
        <Text
            color={colors.text}
            fontSize={14}
            fontWeight="semibold"
            numberOfLines={1}
            iosRenderer="core-text"
        >
            {value}
        </Text>
    </View>
);

const ScanNameHeader = ({
    details,
    onRenamed,
}: {
    details: ScanDetails;
    onRenamed: (name: string) => void;
}) => {
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const mounted = useRef(true);
    const queue = useRef<Promise<unknown>>(Promise.resolve());
    const typed = useRef<string | undefined>(undefined);
    const { scan } = details;

    // Leaving the screen with a rename still waiting sends it instead of dropping it.
    const saveRef = useRef<(name: string) => void>(() => undefined);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            clearTimeout(timer.current);
            if (typed.current !== undefined) {
                saveRef.current(typed.current);
            }
        };
    }, []);

    const save = (name: string) => {
        // One rename at a time, in the order typed, so a slow earlier request cannot land after a later one.
        queue.current = queue.current.then(async () => {
            try {
                const store = await getScanStore();
                const { synced } = await renameScan(
                    store,
                    renameCloudScan,
                    { id: scan.id, cloudOnly: details.cloudOnly },
                    name,
                );
                if (mounted.current) {
                    setError("");
                    setNotice(
                        synced
                            ? ""
                            : "Saved on this device. It will sync to your other devices when the service is reachable.",
                    );
                    onRenamed(name.trim());
                }
            } catch (reason) {
                if (mounted.current) {
                    setError(`Could not rename scan: ${String(reason)}`);
                }
            }
        });
    };

    saveRef.current = save;

    const rename = (name: string) => {
        clearTimeout(timer.current);
        typed.current = undefined;
        if (name.trim() === "") {
            return;
        }
        typed.current = name;
        timer.current = setTimeout(() => {
            typed.current = undefined;
            save(name);
        }, 700);
    };

    return (
        <View {...styles.header}>
            <Text
                color={colors.textSubtle}
                fontSize={13}
                fontWeight="semibold"
                layout={{ marginBottom: 6 }}
                numberOfLines={1}
                iosRenderer="core-text"
            >
                Name
            </Text>
            <TextInput
                {...styles.nameInput}
                defaultValue={scan.name}
                onTextChanged={(change) => rename(change.text)}
            />
            <Text
                color={colors.textSubtle}
                fontSize={13}
                layout={{ marginTop: 8 }}
                numberOfLines={1}
                iosRenderer="core-text"
            >
                {[
                    formatDate(scan.created_at),
                    formatDuration(scan.duration_seconds),
                ]
                    .filter(Boolean)
                    .join("  ·  ")}
            </Text>
            {notice !== "" && (
                <Text
                    color={colors.textMuted}
                    fontSize={13}
                    layout={{ marginTop: 8 }}
                    iosRenderer="label"
                >
                    {notice}
                </Text>
            )}
            {error !== "" && (
                <Text
                    color={colors.dangerText}
                    fontSize={13}
                    layout={{ marginTop: 8 }}
                    iosRenderer="label"
                >
                    {error}
                </Text>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    header: {
        layout: { alignSelf: "stretch", marginBottom: 20 },
    },
    stage: {
        style: {
            background: colors.surface,
            borderColor: colors.border,
            cornerRadius: 28,
        },
        layout: {
            borderWidth: 1,
            alignItems: "center",
            padding: 24,
            marginHorizontal: 16,
            marginTop: 16,
        },
    },
    facts: {
        style: {
            background: colors.surfaceRaised,
            borderColor: colors.border,
            cornerRadius: theme.radii.md,
        },
        layout: {
            alignSelf: "stretch",
            borderWidth: 1,
            paddingHorizontal: 14,
            paddingVertical: 6,
            marginBottom: 16,
        },
    },
    factRow: {
        layout: {
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            paddingVertical: 8,
        },
    },
    confirm: {
        layout: { alignSelf: "stretch", marginBottom: 4 },
    },
    nameInput: {
        style: {
            background: colors.surfaceRaised,
            borderColor: colors.borderStrong,
            cornerRadius: theme.radii.md,
        },
        layout: { paddingHorizontal: 14, borderWidth: 1 },
    },
});
