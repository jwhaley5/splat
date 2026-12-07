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
import { type ReactNode, useEffect, useRef, useState } from "react";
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
import { uploadScan } from "../api/uploadScan";
import { useScan } from "../api/useScan";
import { parseDimensions } from "../library";
import {
    formatDate,
    formatDimensions,
    formatDuration,
    partialScanWarning,
    remoteLabel,
    splatCacheKey,
} from "../format";
import type { ScanDetails } from "../types";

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
                <ReviewStage
                    details={data}
                    title={renamed ?? data.scan.name}
                    nameHeader={
                        <ScanNameHeader details={data} onRenamed={setRenamed} />
                    }
                />
            ) : (
                <View {...styles.stage}>
                    {isLoading && (
                        <Text color={colors.textMuted}>Loading scan…</Text>
                    )}
                    {isError && (
                        <Text color={colors.textMuted} fontSize={16}>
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
    const inCloud = available || cloudOnly;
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
    const canUpload =
        available &&
        (remote.state === "not_uploaded" || remote.state === "upload_failed");

    const upload = () => {
        uploadScan(camera, scan).catch(() => undefined);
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
                >
                    {cloudOnly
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
                >
                    {cloudOnly
                        ? "This scan was recorded on another device. You can view and save its splat here."
                        : available
                          ? "Your splat is built in the cloud once the scan has uploaded. You can also play back or share the recording."
                          : (scan.error ??
                            "The recording file is missing or the scan did not finish.")}
                </Text>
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
                                >
                                    {partialScanWarning(remote.registeredRatio)}
                                </Text>
                            )}
                        {remote.state === "ready" && dimensionsText !== "" && (
                            <Text
                                color={colors.textMuted}
                                fontSize={14}
                                layout={{ marginBottom: 12 }}
                            >
                                {`Room size: ${dimensionsText}`}
                            </Text>
                        )}
                        {canUpload && (
                            <View
                                layout={{
                                    alignSelf: "stretch",
                                    marginBottom: 10,
                                }}
                            >
                                <Button
                                    title="Upload and build splat"
                                    onPress={upload}
                                />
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
                    >
                        {error}
                    </Text>
                )}
            </View>
        </>
    );
};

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
                >
                    {notice}
                </Text>
            )}
            {error !== "" && (
                <Text
                    color={colors.dangerText}
                    fontSize={13}
                    layout={{ marginTop: 8 }}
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
    nameInput: {
        style: {
            background: colors.surfaceRaised,
            borderColor: colors.borderStrong,
            cornerRadius: theme.radii.md,
        },
        layout: { paddingHorizontal: 14, borderWidth: 1 },
    },
});
