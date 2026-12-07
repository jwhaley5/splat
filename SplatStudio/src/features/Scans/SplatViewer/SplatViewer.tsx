import { useEffect, useState } from "react";
import { Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { SplatView, SplatViewHost } from "app-splatview";
import { Button } from "@/components/Button";
import { CloseButton } from "@/components/Camera/CloseButton";
import { StatusPill } from "@/components/Camera/StatusPill";
import { useRootNavigation, useRouteParams } from "@/navigation/types";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";
import { formatDimensions } from "../format";

const { colors } = theme;

type ViewerState =
    | { type: "downloading"; progress: number }
    | { type: "loading" }
    | { type: "ready"; gaussians: number }
    | { type: "failed"; message: string };

const describe = (state: ViewerState) => {
    switch (state.type) {
        case "downloading":
            return `Downloading ${Math.round(state.progress * 100)}%`;
        case "loading":
            return "Preparing splat…";
        default:
            return "";
    }
};

export const SplatViewer = () => {
    const { url, cacheKey, title, dimensions } = useRouteParams<"Viewer">();
    const navigation = useRootNavigation();
    const insets = useSafeAreaInsets();
    const [viewer] = useState(() => new SplatView());
    const [state, setState] = useState<ViewerState>({
        type: "downloading",
        progress: 0,
    });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        setState({ type: "downloading", progress: 0 });
        viewer.onStateChange = (event) => {
            try {
                setState(JSON.parse(event) as ViewerState);
            } catch {
                // An unreadable update from the native view changes nothing on screen.
            }
        };
        try {
            viewer.load(url, cacheKey);
        } catch (error) {
            setState({ type: "failed", message: String(error) });
        }
        return () => {
            viewer.onStateChange = undefined;
        };
    }, [viewer, url, cacheKey, attempt]);

    const [saveError, setSaveError] = useState("");
    const save = () => {
        try {
            setSaveError("");
            viewer.shareSplat(cacheKey, title);
        } catch (error) {
            setSaveError(String(error));
        }
    };

    const ready = state.type === "ready";
    const size = formatDimensions(dimensions);

    return (
        <View {...styles.screen}>
            <SplatViewHost splatView={viewer} layout={{ flex: 1 }} />
            <View
                layout={{
                    position: "absolute",
                    top: insets.top + 8,
                    left: 16,
                }}
            >
                <CloseButton onPress={() => navigation.goBack()} />
            </View>
            <View
                isUserInteractionEnabled={false}
                layout={{ ...styles.top.layout, top: insets.top + 12 }}
            >
                <Text
                    color={colors.text}
                    fontSize={16}
                    fontWeight="semibold"
                    numberOfLines={1}
                >
                    {title}
                </Text>
                {size !== "" && (
                    <Text
                        color={colors.textMuted}
                        fontSize={13}
                        layout={{ marginTop: 2 }}
                    >
                        {size}
                    </Text>
                )}
            </View>
            {!ready && state.type !== "failed" && (
                <View
                    isUserInteractionEnabled={false}
                    layout={styles.center.layout}
                >
                    <StatusPill label={describe(state)} tone="busy" />
                </View>
            )}
            {state.type === "failed" && (
                <View
                    style={styles.problem.style}
                    layout={styles.problem.layout}
                >
                    <Text
                        color={colors.dangerText}
                        fontSize={14}
                        lineHeight={20}
                        layout={{ marginBottom: 12 }}
                    >
                        {state.message}
                    </Text>
                    <Button
                        title="Try again"
                        variant="secondary"
                        onPress={() => setAttempt((count) => count + 1)}
                    />
                </View>
            )}
            {ready && (
                <View
                    layout={{
                        ...styles.bottom.layout,
                        bottom: insets.bottom + 24,
                    }}
                >
                    <Text
                        color={colors.textMuted}
                        fontSize={13}
                        layout={{ marginBottom: 12 }}
                    >
                        Drag to orbit · pinch to zoom · two fingers to move
                    </Text>
                    <View
                        layout={{
                            flexDirection: "row",
                            alignSelf: "stretch",
                        }}
                    >
                        <View layout={{ flex: 1, marginRight: 8 }}>
                            <Button
                                title="Reset view"
                                variant="secondary"
                                onPress={() => viewer.resetView()}
                            />
                        </View>
                        <View layout={{ flex: 1, marginLeft: 8 }}>
                            <Button title="Save .ply" onPress={save} />
                        </View>
                    </View>
                    {saveError !== "" && (
                        <Text
                            color={colors.dangerText}
                            fontSize={13}
                            layout={{ marginTop: 8 }}
                        >
                            {saveError}
                        </Text>
                    )}
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    screen: {
        style: { background: colors.background },
        layout: { flex: 1 },
    },
    top: {
        layout: {
            position: "absolute",
            left: 72,
            right: 72,
            alignItems: "center",
        },
    },
    center: {
        layout: {
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            alignItems: "center",
            justifyContent: "center",
        },
    },
    problem: {
        style: {
            background: colors.overlay,
            borderColor: colors.overlayBorder,
            cornerRadius: theme.radii.md,
        },
        layout: {
            position: "absolute",
            left: 24,
            right: 24,
            top: 200,
            padding: 16,
            borderWidth: 1,
        },
    },
    bottom: {
        layout: {
            position: "absolute",
            left: 24,
            right: 24,
            alignItems: "center",
        },
    },
});
