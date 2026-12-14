import { Text, View } from "nitro-ui-renderer";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";

const { colors } = theme;

export type ChipTone = "ready" | "busy" | "muted" | "danger";

// The same colours as the web client's badges: ready is success, busy is info, failed is error.
const tones: Record<ChipTone, { dot: string; text: string; fill: string }> = {
    ready: { dot: colors.success, text: colors.success, fill: theme.fills.success },
    busy: { dot: colors.info, text: colors.info, fill: theme.fills.info },
    muted: { dot: colors.textSubtle, text: colors.textMuted, fill: theme.fills.neutral },
    danger: { dot: colors.danger, text: colors.dangerText, fill: theme.fills.danger },
};

export const StatusChip = ({
    label,
    tone,
}: {
    label: string;
    tone: ChipTone;
}) => {
    const palette = tones[tone];

    return (
        <View
            isUserInteractionEnabled={false}
            style={{
                background: palette.fill,
                cornerRadius: theme.radii.pill,
            }}
            layout={styles.chip.layout}
        >
            <View
                style={{ background: palette.dot, cornerRadius: 4 }}
                layout={{ width: 8, height: 8, marginRight: 7 }}
            />
            <Text
                color={palette.text}
                fontSize={13}
                fontWeight="semibold"
                numberOfLines={1}
                iosRenderer="core-text"
            >
                {label}
            </Text>
        </View>
    );
};

const styles = StyleSheet.create({
    chip: {
        layout: {
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "flex-start",
            paddingHorizontal: 10,
            paddingVertical: 5,
        },
    },
});
