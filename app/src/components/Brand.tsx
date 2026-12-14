import { Image, Text, View } from "nitro-ui-renderer";
import mark from "@/assets/brand/mark.png";
import splat from "@/assets/brand/splat.png";
import { theme } from "@/theme";

const { colors } = theme;

export const BrandMark = ({
    size = 40,
    opacity = 1,
}: {
    size?: number;
    opacity?: number;
}) => {
    return (
        <Image
            image={mark}
            resizeMode="contain"
            isUserInteractionEnabled={false}
            style={{ opacity }}
            layout={{ width: size, height: size }}
        />
    );
};

export const SplatArt = ({
    size = 200,
    opacity = 1,
}: {
    size?: number;
    opacity?: number;
}) => {
    return (
        <Image
            image={splat}
            resizeMode="contain"
            isUserInteractionEnabled={false}
            style={{ opacity }}
            layout={{ width: size, height: size }}
        />
    );
};

export const Wordmark = ({
    size = 22,
    showMark = true,
}: {
    size?: number;
    showMark?: boolean;
}) => {
    return (
        <View layout={{ flexDirection: "row", alignItems: "center" }}>
            {showMark && <BrandMark size={size * 1.5} />}
            <Text
                color={colors.text}
                fontSize={size}
                fontWeight="bold"
                numberOfLines={1}
                iosRenderer="core-text"
                layout={{ marginLeft: showMark ? 8 : 0 }}
            >
                Splat
            </Text>
            <Text
                color={colors.accent}
                fontSize={size}
                fontWeight="bold"
                numberOfLines={1}
                iosRenderer="core-text"
            >
                Studio
            </Text>
        </View>
    );
};

export const EmptyState = ({
    title,
    hint,
}: {
    title: string;
    hint?: string;
}) => {
    return (
        <View layout={{ alignItems: "center", paddingVertical: 48 }}>
            <SplatArt size={132} opacity={0.9} />
            <Text
                color={colors.text}
                fontSize={18}
                fontWeight="semibold"
                layout={{ marginTop: 8 }}
                numberOfLines={1}
                iosRenderer="core-text"
            >
                {title}
            </Text>
            {hint && (
                <Text
                    color={colors.textMuted}
                    fontSize={14}
                    lineHeight={20}
                    layout={{ marginTop: 6 }}
                    iosRenderer="label"
                >
                    {hint}
                </Text>
            )}
        </View>
    );
};
