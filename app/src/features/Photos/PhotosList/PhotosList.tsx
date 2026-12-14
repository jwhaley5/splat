import { useState } from "react";
import { ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import { EmptyState } from "@/components/Brand";
import { Button } from "@/components/Button";
import { theme } from "@/theme";
import { usePhotos } from "../api/usePhotos";
import { PhotoTile } from "./PhotoTile";

const { colors } = theme;
const PAGE_SIZE = 12;

export const PhotosList = () => {
    const { data, isLoading, isError, error } = usePhotos();
    const [limit, setLimit] = useState(PAGE_SIZE);
    const [openError, setOpenError] = useState("");
    const photos = data ?? [];

    return (
        <ScrollView layout={{ flex: 1 }}>
            <ScrollViewContent layout={{ paddingHorizontal: 24 }}>
                <Text
                    color={colors.textMuted}
                    fontSize={15}
                    layout={{ marginBottom: 18 }}
                    iosRenderer="label"
                >
                    Open a photo to view it or share it using the iOS share
                    button.
                </Text>
                {isError && (
                    <Text color={colors.dangerText} iosRenderer="label">
                        {String(error)}
                    </Text>
                )}
                {openError !== "" && (
                    <Text color={colors.dangerText} iosRenderer="label">
                        {openError}
                    </Text>
                )}
                {isLoading && (
                    <Text
                        color={colors.textMuted}
                        numberOfLines={1}
                        iosRenderer="core-text"
                    >
                        Loading photos…
                    </Text>
                )}
                {data?.length === 0 && (
                    <EmptyState
                        title="No photos yet"
                        hint="Choose Capture from the menu and switch to Photo to take your first one."
                    />
                )}
                <View
                    layout={{
                        flexDirection: "row",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                    }}
                >
                    {photos.slice(0, limit).map((photo, index) => (
                        <PhotoTile
                            key={photo.filename}
                            photo={photo}
                            index={photos.length - index}
                            onError={setOpenError}
                        />
                    ))}
                </View>
                {photos.length > limit && (
                    <View layout={{ marginBottom: 20 }}>
                        <Button
                            title="Show more"
                            variant="secondary"
                            onPress={() => setLimit(limit + PAGE_SIZE)}
                        />
                    </View>
                )}
            </ScrollViewContent>
        </ScrollView>
    );
};
