import { Text, View } from "nitro-ui-renderer";
import { Pressable } from "@/components/Pressable";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";

const { colors } = theme;

export type SegmentOption<T extends string> = { value: T; label: string };

export const SegmentedControl = <T extends string>({
    options,
    value,
    onChange,
    compact = false,
}: {
    options: SegmentOption<T>[];
    value: T;
    onChange: (value: T) => void;
    /** Smaller segments for the scan camera's top controls. */
    compact?: boolean;
}) => {
    return (
        <View {...(compact ? styles.compactTrack : styles.track)}>
            {options.map((option) => {
                const selected = option.value === value;
                return (
                    <Pressable
                        key={option.value}
                        onPress={() => onChange(option.value)}
                        style={
                            selected ? styles.selected.style : styles.idle.style
                        }
                        layout={
                            compact
                                ? styles.compactSegment.layout
                                : styles.segment.layout
                        }
                    >
                        <Text
                            color={selected ? colors.onAccent : colors.text}
                            fontSize={compact ? 12 : 14}
                            fontWeight="semibold"
                            numberOfLines={1}
                            iosRenderer="core-text"
                        >
                            {option.label}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
};

const styles = StyleSheet.create({
    track: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: theme.radii.pill,
        },
        layout: { flexDirection: "row", padding: 3, borderWidth: 1 },
    },
    compactTrack: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: theme.radii.pill,
        },
        layout: { flexDirection: "row", padding: 2, borderWidth: 1 },
    },
    segment: {
        layout: {
            paddingHorizontal: 16,
            paddingVertical: 8,
            alignItems: "center",
            justifyContent: "center",
        },
    },
    compactSegment: {
        layout: {
            paddingHorizontal: 10,
            paddingVertical: 5,
            alignItems: "center",
            justifyContent: "center",
        },
    },
    selected: {
        style: { background: colors.accent, cornerRadius: theme.radii.pill },
    },
    idle: {
        style: { background: "#00000000", cornerRadius: theme.radii.pill },
    },
});
