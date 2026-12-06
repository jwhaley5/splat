import { Text, TextInput, View } from "nitro-ui-renderer";
import { SplatArt } from "@/components/Brand";
import { Button } from "@/components/Button";
import { useState } from "react";
import { useScanCamera } from "@/cameras";
import { useRootNavigation } from "@/navigation/types";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import { getScanStore } from "../api/getScanStore";
import { useScan } from "../api/useScan";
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
    const camera = useScanCamera();
    const [error, setError] = useState("");
    const { scan, available } = details;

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
                {available ? "Scan recorded" : "Recording unavailable"}
            </Text>
            <Text
                color={colors.textMuted}
                fontSize={14}
                lineHeight={20}
                layout={{ marginTop: 8, marginBottom: 20 }}
            >
                {available
                    ? "Your splat will appear here once reconstruction is available. For now, you can play back or share the recording."
                    : scan.error ??
                      "The recording file is missing or the scan did not finish."}
            </Text>
            {available && (
                <View layout={{ alignSelf: "stretch" }}>
                    <Button
                        title="Play / share recording"
                        variant="secondary"
                        onPress={openRecording}
                    />
                </View>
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
    const { scan } = details;

    const rename = (name: string) => {
        if (name.trim() === "") {
            return;
        }
        getScanStore()
            .then((store) => store.rename(scan.id, name))
            .catch((reason) =>
                setError(`Could not rename scan: ${String(reason)}`),
            );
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
                    new Date(scan.created_at).toLocaleString(),
                    formatDuration(scan.duration_seconds),
                ]
                    .filter(Boolean)
                    .join("  ·  ")}
            </Text>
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

const formatDuration = (seconds: number | null) => {
    if (seconds === null) {
        return "";
    }
    const whole = Math.max(0, Math.round(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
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
