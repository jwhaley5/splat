import { useEffect, useState } from "react";
import { Text, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { SplatView, SplatViewHost } from "app-splatview";
import { Button } from "@/components/Button";
import { Pressable } from "@/components/Pressable";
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
    const [viewer] = useState(() => {
        const view = new SplatView();
        // Rooms read best sideways, and every drag here should move the camera, not go back a screen.
        view.opensInLandscape = true;
        view.disablesBackSwipe = true;
        return view;
    });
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

    // The gesture hint shows briefly once the splat is up, then gets out of the way.
    const [showHint, setShowHint] = useState(false);
    useEffect(() => {
        if (!ready) {
            return;
        }
        setShowHint(true);
        const timer = setTimeout(() => setShowHint(false), 5000);
        return () => clearTimeout(timer);
    }, [ready]);

    // In landscape the notch and home indicator sit at the sides, so the chrome pads all four edges.
    const edge = {
        top: insets.top + 8,
        left: insets.left + 12,
        right: insets.right + 12,
        bottom: insets.bottom + 12,
    };

    return (
        <View {...styles.screen}>
            <SplatViewHost splatView={viewer} layout={{ flex: 1 }} />
            <View
                layout={{
                    ...styles.bar.layout,
                    top: edge.top,
                    left: edge.left,
                    right: edge.right,
                }}
            >
                <View {...styles.titlePill}>
                    <Pressable
                        onPress={() => navigation.goBack()}
                        {...styles.close}
                    >
                        <Text
                            color={colors.text}
                            fontSize={15}
                            fontWeight="semibold"
                            numberOfLines={1}
                            iosRenderer="core-text"
                        >
                            ✕
                        </Text>
                    </Pressable>
                    <View
                        isUserInteractionEnabled={false}
                        layout={{ flexShrink: 1, marginLeft: 10 }}
                    >
                        <Text
                            color={colors.text}
                            fontSize={14}
                            fontWeight="semibold"
                            numberOfLines={1}
                            iosRenderer="core-text"
                        >
                            {title}
                        </Text>
                        {size !== "" && (
                            <Text
                                color={colors.textMuted}
                                fontSize={12}
                                numberOfLines={1}
                                iosRenderer="core-text"
                            >
                                {size}
                            </Text>
                        )}
                    </View>
                </View>
                {ready && (
                    <View layout={{ flexDirection: "row", marginLeft: 8 }}>
                        <ChromeButton
                            title="Reset"
                            onPress={() => viewer.resetView()}
                        />
                        <View layout={{ width: 8 }} />
                        <ChromeButton title="Save" onPress={save} />
                    </View>
                )}
            </View>
            {saveError !== "" && (
                <View
                    isUserInteractionEnabled={false}
                    layout={{
                        position: "absolute",
                        top: edge.top + 52,
                        right: edge.right,
                        left: edge.left,
                        alignItems: "flex-end",
                    }}
                >
                    <Text
                        color={colors.dangerText}
                        fontSize={13}
                        iosRenderer="label"
                    >
                        {saveError}
                    </Text>
                </View>
            )}
            {!ready && state.type !== "failed" && (
                <View
                    isUserInteractionEnabled={false}
                    layout={styles.center.layout}
                >
                    <StatusPill label={describe(state)} tone="busy" />
                </View>
            )}
            {state.type === "failed" && (
                <View layout={styles.center.layout}>
                    <View {...styles.problem}>
                        <Text
                            color={colors.dangerText}
                            fontSize={14}
                            lineHeight={20}
                            layout={{ marginBottom: 12 }}
                            iosRenderer="label"
                        >
                            {state.message}
                        </Text>
                        <Button
                            title="Try again"
                            variant="secondary"
                            onPress={() => setAttempt((count) => count + 1)}
                        />
                    </View>
                </View>
            )}
            {ready && showHint && (
                <View
                    isUserInteractionEnabled={false}
                    layout={{
                        position: "absolute",
                        bottom: edge.bottom,
                        left: edge.left,
                        right: edge.right,
                        alignItems: "center",
                    }}
                >
                    <View {...styles.hint}>
                        <Text
                            color={colors.textMuted}
                            fontSize={12}
                            iosRenderer="label"
                        >
                            Drag to orbit · two fingers to move, pinch and turn
                        </Text>
                    </View>
                </View>
            )}
        </View>
    );
};

/** A small glass pill for the viewer's top bar, so the controls stay out of the picture. */
const ChromeButton = ({
    title,
    onPress,
}: {
    title: string;
    onPress: () => void;
}) => (
    <Pressable onPress={onPress} {...styles.chromeButton}>
        <Text
            color={colors.text}
            fontSize={13}
            fontWeight="semibold"
            numberOfLines={1}
            iosRenderer="core-text"
        >
            {title}
        </Text>
    </Pressable>
);

const glass = {
    background: colors.overlay,
    borderColor: colors.overlayBorder,
    cornerRadius: theme.radii.pill,
};

const styles = StyleSheet.create({
    screen: {
        style: { background: colors.background },
        layout: { flex: 1 },
    },
    bar: {
        layout: {
            position: "absolute",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
        },
    },
    titlePill: {
        style: glass,
        layout: {
            flexDirection: "row",
            alignItems: "center",
            flexShrink: 1,
            maxWidth: 360,
            paddingLeft: 4,
            paddingRight: 14,
            paddingVertical: 4,
            borderWidth: 1,
        },
    },
    close: {
        style: { background: colors.border, cornerRadius: 16 },
        layout: {
            width: 32,
            height: 32,
            alignItems: "center",
            justifyContent: "center",
        },
    },
    chromeButton: {
        style: glass,
        layout: {
            height: 40,
            paddingHorizontal: 14,
            borderWidth: 1,
            alignItems: "center",
            justifyContent: "center",
        },
    },
    hint: {
        style: glass,
        layout: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1 },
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
            maxWidth: 420,
            marginHorizontal: 24,
            padding: 16,
            borderWidth: 1,
        },
    },
});
