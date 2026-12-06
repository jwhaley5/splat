import { Text, TextInput, View } from "nitro-ui-renderer";
import { SplatArt } from "@/components/Brand";
import { Button } from "@/components/Button";
import { useRef, useState } from "react";
import { useCamera } from "@/cameras";
import { useRootNavigation } from "@/navigation/types";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import { getScanStore } from "../api/getScanStore";
import { useRemoteStatus } from "../api/remoteStatus";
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
    remoteLabel,
    splatCacheKey,
} from "../format";
import type { ScanDetails } from "../types";

const { colors } = theme;

export const ScanReview = ({ id }: { id: string }) => {
    const navigation = useRootNavigation();
    const { data, isLoading, isError, error } = useScan(id);

    return (
        <View {...styles.container}>
            <View {...styles.stage}>
                {isLoading && (
                    <Text color={colors.textMuted}>Loading scan…</Text>
                )}
                {isError && (
                    <Text color={colors.textMuted} fontSize={16}>
                        {String(error instanceof Error ? error.message : error)}
                    </Text>
                )}
                {data && <ReviewStage details={data} />}
            </View>
            {data && <ScanDetailsFooter details={data} />}
            <View layout={{ marginTop: 16 }}>
                <Button title="Done" onPress={() => navigation.popToTop()} />
            </View>
        </View>
    );
};

const ReviewStage = ({ details }: { details: ScanDetails }) => {
    const camera = useCamera();
    const navigation = useRootNavigation();
    const [error, setError] = useState("");
    const { scan, available, cloudOnly } = details;
    const inCloud = available || cloudOnly;
    const remote = useRemoteStatus(scan);
    const dimensions =
        remote.dimensions ?? parseDimensions(details.dimensions_json);
    const dimensionsText = formatDimensions(dimensions);
    const canUpload =
        available &&
        (remote.state === "not_uploaded" || remote.state === "upload_failed");

    const upload = () => {
        uploadScan(camera, scan).catch(() => undefined);
    };

    const openViewer = (url: string, cacheKey: string) => {
        navigation.navigate("Viewer", {
            url,
            cacheKey,
            title: scan.name,
            dimensions,
        });
    };

    const openInEditor = (url: string) => {
        try {
            // A signed link has no file extension, so the viewer needs the filename to know the format.
            camera.openUrl(
                `https://superspl.at/editor?load=${encodeURIComponent(
                    url,
                )}&filename=scene.ply`,
            );
        } catch (reason) {
            setError(String(reason));
        }
    };

    const downloadSplat = (url: string) => {
        try {
            camera.openUrl(url);
        } catch (reason) {
            setError(String(reason));
        }
    };

    const openRecording = () => {
        try {
            camera.openRecording(scan.relative_path);
        } catch (reason) {
            setError(String(reason));
        }
    };

    return (
        <>
            <SplatArt size={160} opacity={0.9} />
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
                            layout={{ alignSelf: "stretch", marginBottom: 10 }}
                        >
                            <Button
                                title="View draft (still refining)"
                                variant="secondary"
                                onPress={() =>
                                    openViewer(
                                        remote.draftUrl!,
                                        `${scan.id}_draft${remote.draftStep ?? 0}`,
                                    )
                                }
                            />
                        </View>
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
                            layout={{ alignSelf: "stretch", marginBottom: 10 }}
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
                                    onPress={() =>
                                        openViewer(
                                            remote.splatUrl!,
                                            splatCacheKey(
                                                scan.id,
                                                remote.updatedAt,
                                            ),
                                        )
                                    }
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
                                    onPress={() =>
                                        openInEditor(remote.splatUrl!)
                                    }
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
                                    onPress={() =>
                                        downloadSplat(remote.splatUrl!)
                                    }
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
        </>
    );
};

const ScanDetailsFooter = ({ details }: { details: ScanDetails }) => {
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const { scan } = details;

    const rename = (name: string) => {
        if (name.trim() === "") {
            return;
        }
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
            getScanStore()
                .then((store) =>
                    renameScan(
                        store,
                        renameCloudScan,
                        {
                            id: scan.id,
                            cloudOnly: details.cloudOnly,
                            remote_state: scan.remote_state,
                        },
                        name,
                    ),
                )
                .then(({ synced }) => {
                    setError("");
                    setNotice(
                        synced
                            ? ""
                            : "Saved on this device. It has not synced to your other devices yet.",
                    );
                })
                .catch((reason) =>
                    setError(`Could not rename scan: ${String(reason)}`),
                );
        }, 700);
    };

    return (
        <View layout={{ paddingTop: 16 }}>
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
    container: {
        layout: { flex: 1, paddingHorizontal: 20, paddingBottom: 12 },
    },
    stage: {
        style: {
            background: colors.surface,
            borderColor: colors.border,
            cornerRadius: 28,
        },
        layout: {
            flex: 1,
            borderWidth: 1,
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
        },
    },
    nameInput: {
        style: {
            background: colors.surface,
            borderColor: colors.borderStrong,
            cornerRadius: theme.radii.md,
        },
        layout: { paddingHorizontal: 14, borderWidth: 1 },
    },
});
