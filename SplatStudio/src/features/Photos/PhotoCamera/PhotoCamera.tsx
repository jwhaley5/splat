import { CameraHost } from "app-camera";
import { Text, View } from "nitro-ui-renderer";
import { BrandMark } from "@/components/Brand";
import { CaptureButton } from "@/components/Camera/CaptureButton";
import { StatusPill } from "@/components/Camera/StatusPill";
import { ViewfinderCorners } from "@/components/Camera/ViewfinderCorners";
import { usePhotoCamera } from "@/cameras";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import { usePhotoStatus } from "../api/usePhotoStatus";

const { colors } = theme;

export const PhotoCamera = () => {
    const camera = usePhotoCamera();
    const status = usePhotoStatus();

    return (
        <>
            <View {...styles.preview}>
                <CameraHost camera={camera} layout={{ flex: 1 }} />
                <ViewfinderCorners />
                <View isUserInteractionEnabled={false} {...styles.brand}>
                    <BrandMark size={34} opacity={0.9} />
                </View>
                <View isUserInteractionEnabled={false} {...styles.pill}>
                    <StatusPill label="Photo" />
                </View>
            </View>
            <View {...styles.controls}>
                <Text
                    color={colors.textMuted}
                    fontSize={14}
                    lineHeight={20}
                    layout={{ marginBottom: 14, alignSelf: "stretch" }}
                >
                    {status}
                </Text>
                <CaptureButton mode="photo" onPress={() => camera.capture()} />
                <Text
                    color={colors.text}
                    fontSize={14}
                    fontWeight="semibold"
                    layout={{ marginTop: 10 }}
                >
                    Take photo
                </Text>
            </View>
        </>
    );
};

const styles = StyleSheet.create({
    preview: {
        style: {
            background: colors.surface,
            borderColor: colors.border,
            cornerRadius: 28,
        },
        layout: {
            flex: 1,
            marginHorizontal: 12,
            overflow: "hidden",
            borderWidth: 1,
        },
    },
    brand: {
        layout: { position: "absolute", top: 14, right: 16 },
    },
    pill: {
        layout: {
            position: "absolute",
            top: 16,
            left: 0,
            right: 0,
            alignItems: "center",
        },
    },
    controls: {
        layout: {
            paddingHorizontal: 24,
            paddingTop: 16,
            paddingBottom: 12,
            alignItems: "center",
        },
    },
});
