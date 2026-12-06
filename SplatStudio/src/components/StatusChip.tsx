import { Text, View } from "nitro-ui-renderer";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";

const { colors } = theme;

export type ChipTone = "ready" | "busy" | "muted" | "danger";

const tones: Record<ChipTone, { dot: string; text: string; fill: string }> = {
    ready: { dot: colors.accent, text: colors.accent, fill: "#5FE8D01F" },
    busy: { dot: "#6A84FF", text: "#B8C5FF", fill: "#6A84FF26" },
    muted: {
        dot: colors.textSubtle,
        text: colors.textMuted,
        fill: "#8A96BE1F",
    },
    danger: { dot: colors.danger, text: colors.dangerText, fill: "#FF6B8A1F" },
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
            <Text color={palette.text} fontSize={13} fontWeight="semibold">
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
