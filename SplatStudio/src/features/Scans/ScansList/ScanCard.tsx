import { Text, View } from "nitro-ui-renderer";
import { Button } from "@/components/Button";
import { useRootNavigation } from "@/navigation/types";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import { useRemoteStatus } from "../api/remoteStatus";
import {
    formatDate,
    formatDuration,
    remoteLabel,
    statusLabels,
} from "../format";
import type { ScanListing } from "../types";

const { colors } = theme;

export const ScanCard = ({ scan }: { scan: ScanListing }) => {
    const navigation = useRootNavigation();
    const unavailable = scan.status === "complete" && !scan.available;
    const remote = useRemoteStatus(scan);

    return (
        <View {...styles.card}>
            <Text color={colors.text} fontSize={17} fontWeight="semibold">
                {scan.name}
            </Text>
            <Text
                color={colors.textMuted}
                fontSize={13}
                layout={{ marginTop: 6 }}
            >
                {formatDate(scan.created_at)}
            </Text>
            <Text
                color={colors.textMuted}
                fontSize={13}
                layout={{ marginTop: 6 }}
            >
                {unavailable
                    ? "Recording unavailable"
                    : statusLabels[scan.status]}
            </Text>
            {scan.available && (
                <Text
                    color={colors.accent}
                    fontSize={13}
                    layout={{ marginTop: 6 }}
                >
                    {remoteLabel(remote.state, remote.message)}
                </Text>
            )}
            {scan.duration_seconds !== null && (
                <Text color={colors.textMuted} fontSize={13}>
                    {formatDuration(scan.duration_seconds)}
                </Text>
            )}
            {scan.error && (
                <Text color={colors.dangerText} fontSize={13}>
                    {scan.error}
                </Text>
            )}
            {scan.available && (
                <View layout={{ marginTop: 12 }}>
                    <Button
                        title="Review"
                        onPress={() =>
                            navigation.navigate("Review", { id: scan.id })
                        }
                    />
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    card: {
        style: {
            background: colors.surface,
            borderColor: colors.border,
            cornerRadius: theme.radii.md,
        },
        layout: { padding: 16, marginBottom: 12, borderWidth: 1 },
    },
});
