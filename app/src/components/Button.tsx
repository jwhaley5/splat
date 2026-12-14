import { Text } from "nitro-ui-renderer";
import { Pressable } from "@/components/Pressable";
import { theme } from "@/theme";

export type ButtonVariant = "primary" | "secondary" | "danger";

const { colors } = theme;

export const Button = ({
    title,
    onPress,
    variant = "primary",
    disabled = false,
}: {
    title: string;
    onPress: () => void;
    variant?: ButtonVariant;
    disabled?: boolean;
}) => {
    const primary = variant === "primary";
    const danger = variant === "danger";
    const secondary = variant === "secondary";

    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            style={{
                background: primary
                    ? theme.gradients.primary
                    : danger
                      ? colors.danger
                      : colors.surface,
                borderColor: secondary ? colors.borderStrong : undefined,
                cornerRadius: theme.radii.md,
                opacity: disabled ? 0.5 : 1,
                boxShadow: primary && !disabled ? theme.shadows.glow : [],
            }}
            layout={{
                paddingHorizontal: 20,
                paddingVertical: 16,
                alignItems: "center",
                borderWidth: secondary ? 1 : 0,
            }}
        >
            <Text
                fontWeight="semibold"
                fontSize={16}
                numberOfLines={1}
                iosRenderer="core-text"
                color={
                    danger
                        ? colors.onDanger
                        : primary
                          ? colors.onPrimary
                          : colors.text
                }
            >
                {title}
            </Text>
        </Pressable>
    );
};
