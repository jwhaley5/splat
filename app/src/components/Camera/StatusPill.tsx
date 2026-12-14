import { Text, View } from "nitro-ui-renderer";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";

const { colors } = theme;

export const StatusPill = ({
    label,
    tone = "ready",
}: {
    label: string;
    tone?: "ready" | "recording" | "error" | "busy";
}) => {
    const dot =
        tone === "recording" || tone === "error"
            ? colors.danger
            : tone === "busy"
              ? colors.textMuted
              : colors.accent;

    return (
        <View isUserInteractionEnabled={false} {...styles.pill}>
            <View
                style={{ background: dot, cornerRadius: 5 }}
                layout={{ width: 10, height: 10, marginRight: 8 }}
            />
            <Text
                color={colors.text}
                fontSize={14}
                fontWeight="semibold"
                layout={{ flexShrink: 1 }}
                iosRenderer="label"
            >
                {label}
            </Text>
        </View>
    );
};

const styles = StyleSheet.create({
    pill: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: theme.radii.pill,
        },
        layout: {
            flexDirection: "row",
            alignItems: "center",
            maxWidth: "100%",
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderWidth: 1,
        },
    },
});
