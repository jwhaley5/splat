import { View } from "nitro-ui-renderer";
import { Pressable } from "@/components/Pressable";
import { theme } from "@/theme";

const { colors } = theme;
const SIZE = 84;
const INNER = 64;
const STOP = 30;

export const CaptureButton = ({
    onPress,
    mode = "record",
    active = false,
    disabled = false,
}: {
    onPress: () => void;
    mode?: "record" | "photo";
    active?: boolean;
    disabled?: boolean;
}) => {
    const stopping = mode === "record" && active;

    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            style={{
                borderColor: stopping ? colors.danger : colors.text,
                cornerRadius: SIZE / 2,
                opacity: disabled ? 0.45 : 1,
            }}
            layout={{
                width: SIZE,
                height: SIZE,
                borderWidth: 4,
                alignItems: "center",
                justifyContent: "center",
            }}
        >
            <View
                style={{
                    background: stopping
                        ? colors.danger
                        : mode === "photo"
                          ? colors.text
                          : theme.gradients.brand,
                    cornerRadius: stopping ? 9 : INNER / 2,
                    boxShadow: stopping || disabled ? [] : theme.shadows.glow,
                }}
                layout={{
                    width: stopping ? STOP : INNER,
                    height: stopping ? STOP : INNER,
                }}
            />
        </Pressable>
    );
};
