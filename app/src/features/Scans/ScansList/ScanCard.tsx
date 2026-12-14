import { Text, View } from "nitro-ui-renderer";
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
import { ScanThumbnail } from "./ScanThumbnail";

const { colors } = theme;
// Wide enough to recognise the room in the picture; 4:3 like most scan frames.
const TILE_WIDTH = 96;
const TILE_HEIGHT = 72;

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
                <ScanThumbnail
                    id={scan.id}
                    url={scan.thumb_url}
                    version={scan.thumb_version}
                    dimmed={!openable}
                    width={TILE_WIDTH}
                    height={TILE_HEIGHT}
                />
            </View>
            <View layout={{ flex: 1 }}>
                <Text
                    color={colors.text}
                    fontSize={17}
                    fontWeight="semibold"
                    numberOfLines={1}
                    iosRenderer="core-text"
                >
                    {displayName(scan)}
                </Text>
                <Text
                    color={colors.textMuted}
                    fontSize={13}
                    layout={{ marginTop: 3, marginBottom: 8 }}
                    iosRenderer="label"
                >
                    {detail}
                </Text>
                <View layout={{ flexDirection: "row", alignItems: "center" }}>
                    {scan.kind === "room" && (
                        <View layout={{ marginRight: 6 }}>
                            <StatusChip label="Room" tone="busy" />
                        </View>
                    )}
                    <StatusChip label={badge.label} tone={badge.tone} />
                </View>
                {note ? (
                    <Text
                        color={colors.textSubtle}
                        fontSize={12}
                        lineHeight={17}
                        numberOfLines={2}
                        layout={{ marginTop: 8 }}
                        iosRenderer="label"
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
                    numberOfLines={1}
                    iosRenderer="core-text"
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
            width: TILE_WIDTH,
            height: TILE_HEIGHT,
            marginRight: 14,
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "center",
        },
    },
});
