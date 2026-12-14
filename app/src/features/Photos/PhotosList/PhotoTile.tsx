import { useState } from "react";
import { Image, Text, View } from "nitro-ui-renderer";
import { ImageFactory, ImageLoader } from "nitro-ui-renderer/hybrids";
import { Pressable } from "@/components/Pressable";
import { useCamera } from "@/cameras";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import type { PhotoRow } from "../types";

const { colors } = theme;
const MAX_PREVIEW_SIZE = 400;

export const PhotoTile = ({
    photo,
    index,
    onError,
}: {
    photo: PhotoRow;
    index: number;
    onError: (message: string) => void;
}) => {
    const camera = useCamera();
    const [failed, setFailed] = useState(false);
    const [image] = useState(
        () =>
            new ImageLoader(
                async () => {
                    try {
                        const original = await ImageFactory.loadFromFileAsync(
                            camera.photoPath(photo.filename),
                        );
                        const scale = Math.min(
                            1,
                            MAX_PREVIEW_SIZE /
                                Math.max(original.width, original.height),
                        );
                        return scale < 1
                            ? await original.resizeAsync(
                                  Math.max(
                                      1,
                                      Math.round(original.width * scale),
                                  ),
                                  Math.max(
                                      1,
                                      Math.round(original.height * scale),
                                  ),
                              )
                            : original;
                    } catch (error) {
                        setFailed(true);
                        throw error;
                    }
                },
                { allowCaching: false },
            ),
    );

    const open = () => {
        try {
            camera.openPhoto(photo.filename);
        } catch (error) {
            onError(String(error));
        }
    };

    return (
        <Pressable onPress={open} {...styles.tile}>
            {failed ? (
                <View
                    layout={{
                        height: 160,
                        justifyContent: "center",
                        alignItems: "center",
                    }}
                >
                    <Text color={colors.textMuted} iosRenderer="label">
                        Preview unavailable
                    </Text>
                </View>
            ) : (
                <Image
                    image={image}
                    resizeMode="cover"
                    layout={{ width: "100%", height: 160 }}
                />
            )}
            <Text
                color={colors.text}
                fontSize={14}
                layout={{ padding: 12 }}
                numberOfLines={1}
                iosRenderer="core-text"
            >
                {`Photo ${index}`}
            </Text>
        </Pressable>
    );
};

const styles = StyleSheet.create({
    tile: {
        style: {
            background: colors.surface,
            borderColor: colors.border,
            cornerRadius: theme.radii.md,
        },
        layout: {
            width: "48%",
            marginBottom: 14,
            overflow: "hidden",
            borderWidth: 1,
        },
    },
});
