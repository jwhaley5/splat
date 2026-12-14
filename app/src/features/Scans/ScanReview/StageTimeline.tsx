import { Text, View } from "nitro-ui-renderer";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import type { RemoteView } from "../api/remoteStatus";
import { useNow } from "../api/useNow";
import { formatElapsed } from "../format";
import {
    buildTimeline,
    estimateGpuCost,
    formatCost,
    totalSeconds,
    type TimelineRow,
} from "../timeline";

const { colors } = theme;

const MARKS: Record<TimelineRow["status"], string> = {
    done: "✓",
    running: "●",
    pending: "○",
    failed: "✕",
};

const markColor = (status: TimelineRow["status"]) =>
    status === "failed"
        ? colors.danger
        : status === "pending"
          ? colors.textSubtle
          : colors.accent;

export const StageTimeline = ({ view }: { view: RemoteView }) => {
    const live = view.state === "queued" || view.state === "processing";
    const now = useNow(live);
    const rows = buildTimeline(view, now);
    const total = totalSeconds(view, now);
    const cost = estimateGpuCost(view, now);

    if (rows.length === 0) {
        return null;
    }

    return (
        <View {...styles.box}>
            {rows.map((row) => (
                <View key={row.key} {...styles.row}>
                    <Text
                        color={markColor(row.status)}
                        fontSize={14}
                        layout={{ width: 22 }}
                        numberOfLines={1}
                        iosRenderer="core-text"
                    >
                        {MARKS[row.status]}
                    </Text>
                    <Text
                        color={
                            row.status === "pending"
                                ? colors.textSubtle
                                : colors.text
                        }
                        fontSize={14}
                        layout={{ flex: 1 }}
                        numberOfLines={1}
                        iosRenderer="core-text"
                    >
                        {row.label}
                    </Text>
                    <Text
                        color={colors.textMuted}
                        fontSize={14}
                        numberOfLines={1}
                        iosRenderer="core-text"
                    >
                        {row.seconds === null ? "" : formatElapsed(row.seconds)}
                    </Text>
                </View>
            ))}
            {total !== null && (
                <Text
                    color={colors.textMuted}
                    fontSize={13}
                    layout={{ marginTop: 8 }}
                    numberOfLines={1}
                    iosRenderer="core-text"
                >
                    {`Total ${formatElapsed(total)} since upload`}
                </Text>
            )}
            {cost !== null && (
                <Text
                    color={colors.textMuted}
                    fontSize={13}
                    layout={{ marginTop: 4 }}
                    numberOfLines={1}
                    iosRenderer="core-text"
                >
                    {formatCost(cost)}
                </Text>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    box: {
        layout: { alignSelf: "stretch", marginBottom: 14 },
    },
    row: {
        layout: {
            flexDirection: "row",
            alignItems: "center",
            paddingVertical: 4,
        },
    },
});
