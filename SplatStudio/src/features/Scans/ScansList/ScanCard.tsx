import { Text, View } from "nitro-ui-renderer";
import { BrandMark } from "@/components/Brand";
import { Pressable } from "@/components/Pressable";
import { StatusChip } from "@/components/StatusChip";
import { useRootNavigation } from "@/navigation/types";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import { useRemoteStatus } from "../api/remoteStatus";
import {
    displayName,
    formatDuration,
    formatShortDate,
    scanBadge,
} from "../format";
import type { ScanListing } from "../types";

const { colors } = theme;

export const ScanCard = ({ scan }: { scan: ScanListing }) => {
    const navigation = useRootNavigation();
    const remote = useRemoteStatus(scan, { details: false });
    const openable = scan.available || scan.cloudOnly;
    const badge = scanBadge(scan, openable, remote);
    const detail = [
        formatShortDate(scan.created_at),
        formatDuration(scan.duration_seconds),
        scan.cloudOnly ? "In your cloud" : "",
    ]
        .filter(Boolean)
        .join("  ·  ");
    const note =
        openable && remote.state === "processing"
            ? remote.draftUrl
                ? "Draft ready. Still refining."
                : remote.message
            : scan.status !== "complete"
              ? scan.error
              : undefined;

    return (
        <Pressable
            disabled={!openable}
            onPress={() => navigation.navigate("Review", { id: scan.id })}
            {...styles.card}
        >
            <View {...styles.tile}>
                <BrandMark size={30} opacity={openable ? 1 : 0.4} />
            </View>
            <View layout={{ flex: 1 }}>
                <Text
                    color={colors.text}
                    fontSize={17}
                    fontWeight="semibold"
                    numberOfLines={1}
                >
                    {displayName(scan)}
                </Text>
                <Text
                    color={colors.textMuted}
                    fontSize={13}
                    layout={{ marginTop: 3, marginBottom: 8 }}
                >
                    {detail}
                </Text>
                <StatusChip label={badge.label} tone={badge.tone} />
                {note ? (
                    <Text
                        color={colors.textSubtle}
                        fontSize={12}
                        lineHeight={17}
                        numberOfLines={2}
                        layout={{ marginTop: 8 }}
                    >
                        {note}
                    </Text>
                ) : null}
            </View>
            {openable && (
                <Text
                    color={colors.textSubtle}
                    fontSize={26}
                    layout={{ marginLeft: 8 }}
                >
                    ›
                </Text>
            )}
        </Pressable>
    );
};

const styles = StyleSheet.create({
    card: {
        style: {
            background: colors.surface,
            borderColor: colors.border,
            cornerRadius: theme.radii.lg,
            boxShadow: theme.shadows.card,
        },
        layout: {
            flexDirection: "row",
            alignItems: "center",
            padding: 14,
            marginBottom: 12,
            borderWidth: 1,
        },
    },
    tile: {
        style: {
            background: colors.surfaceRaised,
            cornerRadius: theme.radii.md,
        },
        layout: {
            width: 56,
            height: 56,
            marginRight: 14,
            alignItems: "center",
            justifyContent: "center",
        },
    },
});
