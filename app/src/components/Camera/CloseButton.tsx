import { Text } from "nitro-ui-renderer";
import { Pressable } from "@/components/Pressable";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";

const { colors } = theme;

export const CloseButton = ({ onPress }: { onPress: () => void }) => {
    return (
        <Pressable onPress={onPress} {...styles.button}>
            <Text
                color={colors.text}
                fontSize={20}
                fontWeight="semibold"
                numberOfLines={1}
                iosRenderer="core-text"
            >
                ✕
            </Text>
        </Pressable>
    );
};

const styles = StyleSheet.create({
    button: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: 22,
        },
        layout: {
            width: 44,
            height: 44,
            borderWidth: 1,
            alignItems: "center",
            justifyContent: "center",
        },
    },
});
