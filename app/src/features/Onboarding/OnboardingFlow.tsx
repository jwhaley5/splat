import { type ReactNode, useEffect, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import type { Camera } from "app-camera";
import { Button } from "@/components/Button";
import { FadeIn } from "@/components/FadeIn";
import { useScreenSize } from "@/components/useIsLandscape";
import { Pressable } from "@/components/Pressable";
import {
    SplatStage,
    TOP_BAR_HEIGHT,
    useSampleSplat,
} from "@/components/SplatStage";
import { useOptionalCamera } from "@/cameras";
import { finishOnboarding } from "./onboarding";
import { theme } from "@/theme";

const { colors } = theme;

/**
 * The screens of the walkthrough, in order. The live sample room stays behind all of them as the guide: it condenses
 * out of sparks while the second card explains splats, the reader turns it themselves in "try", and it bursts in
 * celebration at the end.
 */
type Screen =
    "learn0" | "learn1" | "learn2" | "spin" | "try" | "camera" | "done";

/** The progress bar's segments: a segment fills as the reader moves through its screens. */
const SEGMENTS: Screen[][] = [
    ["learn0", "learn1", "learn2"],
    ["spin", "try"],
    ["camera"],
];

type Permission = "granted" | "denied" | "restricted" | "undetermined";

const readPermission = (camera: Camera | undefined): Permission => {
    if (!camera) {
        return "granted";
    }
    const value = camera.cameraPermission();
    return value === "granted" ||
        value === "undetermined" ||
        value === "restricted"
        ? value
        : "denied";
};

/** Shown once per account after the first sign-in, and again from the menu's "Replay intro". */
export const OnboardingFlow = () => {
    const camera = useOptionalCamera();
    const showcase = useSampleSplat({ assemble: true });
    // Decided once: someone who already allowed the camera (or has none) never sees that step.
    const [askCamera] = useState(() => readPermission(camera) !== "granted");
    const screens: Screen[] = [
        "learn0",
        "learn1",
        "learn2",
        "spin",
        "try",
        ...(askCamera ? (["camera"] as const) : []),
        "done",
    ];
    const [screen, setScreen] = useState<Screen>("learn0");
    const index = screens.indexOf(screen);
    const go = (offset: number) =>
        setScreen(
            screens[Math.min(Math.max(index + offset, 0), screens.length - 1)],
        );
    const next = () => go(1);
    const skipToSetup = () => setScreen(askCamera ? "camera" : "done");

    // The room is the guide: each screen gives it something to do.
    useEffect(() => {
        showcase.autoRotate = screen !== "try";
        if (screen === "learn1") {
            showcase.assemble();
        } else if (screen === "done") {
            showcase.burst();
        }
    }, [screen, showcase]);

    const segments = SEGMENTS.filter(
        (segment) => askCamera || segment[0] !== "camera",
    );

    return (
        <SplatStage
            splatView={showcase}
            top={
                screen === "done" ? undefined : (
                    <TopBar
                        canGoBack={index > 0}
                        onBack={() => go(-1)}
                        segments={segments.map(
                            (segment) =>
                                segment.filter(
                                    (part) => screens.indexOf(part) <= index,
                                ).length / segment.length,
                        )}
                        onSkip={
                            screen === "camera" || screen === "try"
                                ? undefined
                                : skipToSetup
                        }
                    />
                )
            }
        >
            {/* Keyed by screen, so each one settles in afresh. */}
            <View key={screen}>
                {screen === "learn0" && (
                    <Card
                        eyebrow="Capture · 1 of 3"
                        title="Move slowly around your subject."
                        body="A room, an object, a person. Keep it in frame as you circle it."
                        action={<Button title="Next" onPress={next} />}
                    />
                )}
                {screen === "learn1" && (
                    <Card
                        eyebrow="Reconstruct · 2 of 3"
                        title="Rebuilt from light."
                        body="Your recording becomes millions of soft points of light that together form the scene."
                        action={<Button title="Next" onPress={next} />}
                    />
                )}
                {screen === "learn2" && (
                    <Card
                        eyebrow="Revisit · 3 of 3"
                        title="Step back inside."
                        body="Move through it freely, from any angle, at any time."
                        action={<Button title="Next" onPress={next} />}
                    />
                )}
                {screen === "spin" && <SpinBreak onContinue={next} />}
                {screen === "try" && (
                    <TryIt splat={showcase} onContinue={next} />
                )}
                {screen === "camera" && camera && (
                    <CameraStep camera={camera} onDone={next} />
                )}
                {screen === "done" && (
                    <AllSet
                        canCapture={camera !== undefined}
                        onCapture={() => finishOnboarding("Scan")}
                        onExplore={() => finishOnboarding()}
                    />
                )}
            </View>
        </SplatStage>
    );
};

// MARK: Screens

const Card = ({
    eyebrow,
    title,
    body,
    action,
}: {
    eyebrow: string;
    title: string;
    body: string;
    action: ReactNode;
}) => (
    <>
        <FadeIn>
            <Eyebrow>{eyebrow}</Eyebrow>
        </FadeIn>
        <FadeIn delay={0.06}>
            <Title>{title}</Title>
        </FadeIn>
        <FadeIn delay={0.12}>
            <Body>{body}</Body>
        </FadeIn>
        <FadeIn delay={0.18} layout={{ marginTop: 28 }}>
            {action}
        </FadeIn>
    </>
);

/** A pause before the hands-on part: one big line, one button. */
const SpinBreak = ({ onContinue }: { onContinue: () => void }) => (
    <>
        <FadeIn>
            <Eyebrow>Your turn</Eyebrow>
        </FadeIn>
        <FadeIn delay={0.06} layout={{ marginTop: 8 }}>
            <Headline
                size={48}
                words={[
                    { text: "Try" },
                    { text: "it" },
                    { text: "yourself.", accent: true },
                ]}
            />
        </FadeIn>
        <FadeIn delay={0.15}>
            <Body>The scene behind this text is live.</Body>
        </FadeIn>
        <FadeIn delay={0.25} layout={{ marginTop: 28 }}>
            <Button title="Begin" onPress={onContinue} />
        </FadeIn>
    </>
);

type Moves = { orbit: boolean; zoom: boolean; reset: boolean };

/** Ticks off each camera move as the reader makes it on the live room. */
const TryIt = ({
    splat,
    onContinue,
}: {
    splat: ReturnType<typeof useSampleSplat>;
    onContinue: () => void;
}) => {
    const [moves, setMoves] = useState<Moves>({
        orbit: false,
        zoom: false,
        reset: false,
    });
    useEffect(() => {
        splat.onCameraGesture = (event) => {
            try {
                const gesture = JSON.parse(event) as {
                    orbit?: boolean;
                    zoom?: boolean;
                    pan?: boolean;
                    reset?: boolean;
                };
                setMoves((done) => ({
                    orbit: done.orbit || gesture.orbit === true,
                    zoom: done.zoom || gesture.zoom === true,
                    reset: done.reset || gesture.reset === true,
                }));
            } catch {
                // An unreadable gesture report ticks nothing off.
            }
        };
        return () => {
            splat.onCameraGesture = undefined;
        };
    }, [splat]);
    const all = moves.orbit && moves.zoom && moves.reset;

    return (
        <>
            <FadeIn>
                <Eyebrow>{all ? "Complete" : "Interact"}</Eyebrow>
            </FadeIn>
            <FadeIn delay={0.06}>
                <Title>{all ? "Well done." : "Explore the scene."}</Title>
            </FadeIn>
            <View layout={{ marginTop: 16 }}>
                <FadeIn delay={0.12}>
                    <Check done={moves.orbit} label="Drag to look around" />
                </FadeIn>
                <FadeIn delay={0.18}>
                    <Check done={moves.zoom} label="Pinch to move closer" />
                </FadeIn>
                <FadeIn delay={0.24}>
                    <Check
                        done={moves.reset}
                        label="Double-tap to reset the view"
                    />
                </FadeIn>
            </View>
            <FadeIn delay={0.3} layout={{ marginTop: 24 }}>
                {all ? (
                    <Button title="Continue" onPress={onContinue} />
                ) : (
                    <Button
                        title="Skip for now"
                        variant="secondary"
                        onPress={onContinue}
                    />
                )}
            </FadeIn>
        </>
    );
};

/** Explains the camera before the system asks, and leads to Settings when it was turned down before. */
const CameraStep = ({
    camera,
    onDone,
}: {
    camera: Camera;
    onDone: () => void;
}) => {
    const [permission, setPermission] = useState<Permission>(() =>
        readPermission(camera),
    );
    const [asking, setAsking] = useState(false);
    // Sideways on a small phone there is no room for the badge as well as the text and buttons.
    const short = useScreenSize().height < 420;

    // Coming back from Settings with the camera on moves straight on. Reading the status is cheap, so check
    // every second while it is off rather than tracking the app's foreground state.
    useEffect(() => {
        if (permission !== "denied") {
            return;
        }
        const timer = setInterval(() => {
            setPermission(readPermission(camera));
        }, 1000);
        return () => clearInterval(timer);
    }, [camera, permission]);

    // A moment to see the tick before moving on.
    useEffect(() => {
        if (permission !== "granted") {
            return;
        }
        const timer = setTimeout(onDone, 900);
        return () => clearTimeout(timer);
    }, [permission, onDone]);

    const ask = async () => {
        setAsking(true);
        try {
            await camera.requestCameraPermission();
        } finally {
            setAsking(false);
            setPermission(readPermission(camera));
        }
    };

    return (
        <>
            {!short && (
                <FadeIn>
                    <LensBadge on={permission === "granted"} />
                </FadeIn>
            )}
            <FadeIn delay={0.06}>
                <Title>
                    {permission === "granted"
                        ? "Camera enabled."
                        : permission === "denied"
                          ? "Camera access is off."
                          : permission === "restricted"
                            ? "Camera access is restricted."
                            : "Camera access"}
                </Title>
            </FadeIn>
            <FadeIn delay={0.12}>
                <Body>
                    {permission === "denied"
                        ? "Scans and photos need the camera. You can turn it on in Settings."
                        : permission === "restricted"
                          ? "This device limits camera use, so scans and photos are unavailable for now."
                          : "Used only to record scans and photos. Nothing is recorded until you start a capture."}
                </Body>
            </FadeIn>
            {permission !== "granted" && (
                <FadeIn delay={0.18} layout={{ marginTop: 28 }}>
                    {permission === "denied" ? (
                        <Button
                            title="Open Settings"
                            onPress={() => camera.openAppSettings()}
                        />
                    ) : permission === "undetermined" ? (
                        <Button
                            title={asking ? "Asking…" : "Allow camera"}
                            disabled={asking}
                            onPress={() => void ask()}
                        />
                    ) : null}
                    <View
                        layout={{
                            marginTop: permission === "restricted" ? 0 : 12,
                        }}
                    >
                        <Button
                            title={
                                permission === "restricted"
                                    ? "Continue"
                                    : "Not now"
                            }
                            variant={
                                permission === "restricted"
                                    ? "primary"
                                    : "secondary"
                            }
                            onPress={onDone}
                        />
                    </View>
                </FadeIn>
            )}
        </>
    );
};

const AllSet = ({
    canCapture,
    onCapture,
    onExplore,
}: {
    canCapture: boolean;
    onCapture: () => void;
    onExplore: () => void;
}) => (
    <>
        <FadeIn delay={0.2}>
            <View layout={{ flexDirection: "row", alignItems: "center" }}>
                <Sparkle />
                <Text
                    color={colors.text}
                    fontSize={34}
                    fontWeight="bold"
                    numberOfLines={1}
                    iosRenderer="core-text"
                    layout={{ marginHorizontal: 10 }}
                >
                    You’re ready.
                </Text>
                <Sparkle />
            </View>
        </FadeIn>
        <FadeIn delay={0.3}>
            <Body>
                Choose a place or object you’d like to keep, and move slowly
                around it.
            </Body>
        </FadeIn>
        <FadeIn delay={0.4} layout={{ marginTop: 28 }}>
            {canCapture && (
                <Button title="Start a capture" onPress={onCapture} />
            )}
            <View layout={{ marginTop: canCapture ? 12 : 0 }}>
                <Button
                    title="Go to home"
                    variant={canCapture ? "secondary" : "primary"}
                    onPress={onExplore}
                />
            </View>
        </FadeIn>
    </>
);

// MARK: Pieces

const TopBar = ({
    canGoBack,
    onBack,
    segments,
    onSkip,
}: {
    canGoBack: boolean;
    onBack: () => void;
    segments: number[];
    onSkip?: () => void;
}) => (
    <>
        <Pressable
            onPress={onBack}
            disabled={!canGoBack}
            style={{ ...glass, opacity: canGoBack ? 1 : 0 }}
            layout={{
                width: TOP_BAR_HEIGHT,
                height: TOP_BAR_HEIGHT,
                borderWidth: 1,
                alignItems: "center",
                justifyContent: "center",
            }}
        >
            <Text
                color={colors.text}
                fontSize={26}
                fontWeight="medium"
                numberOfLines={1}
                iosRenderer="core-text"
                layout={{ marginTop: -3, marginLeft: -2 }}
            >
                ‹
            </Text>
        </Pressable>
        <View
            layout={{
                flex: 1,
                flexDirection: "row",
                marginHorizontal: 12,
            }}
        >
            {segments.map((filled, segment) => (
                <View
                    key={segment}
                    style={{
                        background: colors.borderStrong,
                        cornerRadius: 2,
                    }}
                    layout={{
                        flex: 1,
                        height: 4,
                        marginLeft: segment === 0 ? 0 : 6,
                        overflow: "hidden",
                    }}
                >
                    <View
                        style={{ background: colors.text, cornerRadius: 2 }}
                        layout={{ width: `${filled * 100}%`, height: 4 }}
                    />
                </View>
            ))}
        </View>
        <Pressable
            onPress={() => onSkip?.()}
            disabled={onSkip === undefined}
            style={{ ...glass, opacity: onSkip ? 1 : 0 }}
            layout={{
                height: TOP_BAR_HEIGHT,
                paddingHorizontal: 16,
                borderWidth: 1,
                justifyContent: "center",
            }}
        >
            <Text
                color={colors.textMuted}
                fontSize={15}
                fontWeight="medium"
                numberOfLines={1}
                iosRenderer="core-text"
            >
                Skip
            </Text>
        </Pressable>
    </>
);

const glass = {
    background: colors.overlay,
    borderColor: colors.overlayBorder,
    cornerRadius: TOP_BAR_HEIGHT / 2,
};

const Eyebrow = ({ children }: { children: string }) => (
    <Text
        color={colors.primary}
        fontSize={13}
        fontWeight="semibold"
        numberOfLines={1}
        iosRenderer="core-text"
    >
        {children}
    </Text>
);

const Title = ({ children }: { children: string }) => (
    <Text
        color={colors.text}
        fontSize={32}
        fontWeight="bold"
        iosRenderer="label"
        layout={{ marginTop: 8 }}
    >
        {children}
    </Text>
);

const Body = ({ children }: { children: string }) => (
    <Text
        color={colors.textMuted}
        fontSize={16}
        lineHeight={24}
        iosRenderer="label"
        layout={{ marginTop: 10 }}
    >
        {children}
    </Text>
);

/** A large line laid out word by word, so one word can be picked out in the main colour. */
const Headline = ({
    words,
    size,
}: {
    words: { text: string; accent?: boolean }[];
    size: number;
}) => (
    <View layout={{ flexDirection: "row", flexWrap: "wrap" }}>
        {words.map((word, position) => (
            <Text
                key={position}
                color={word.accent ? colors.primary : colors.text}
                fontSize={size}
                fontWeight="bold"
                numberOfLines={1}
                iosRenderer="core-text"
                layout={{ marginRight: size * 0.24 }}
            >
                {word.text}
            </Text>
        ))}
    </View>
);

const CHECK_SIZE = 26;

const Check = ({ done, label }: { done: boolean; label: string }) => (
    <View
        layout={{
            flexDirection: "row",
            alignItems: "center",
            paddingVertical: 7,
        }}
    >
        <View
            style={{
                background: done ? colors.accent : undefined,
                borderColor: done ? colors.accent : colors.borderStrong,
                cornerRadius: CHECK_SIZE / 2,
            }}
            layout={{
                width: CHECK_SIZE,
                height: CHECK_SIZE,
                borderWidth: 2,
                alignItems: "center",
                justifyContent: "center",
                marginRight: 12,
            }}
        >
            {done && (
                <Text
                    color={colors.onAccent}
                    fontSize={14}
                    fontWeight="bold"
                    numberOfLines={1}
                    iosRenderer="core-text"
                >
                    ✓
                </Text>
            )}
        </View>
        <Text
            color={done ? colors.text : colors.textMuted}
            fontSize={17}
            fontWeight="medium"
            numberOfLines={1}
            iosRenderer="core-text"
        >
            {label}
        </Text>
    </View>
);

const LENS_SIZE = 64;

/** A drawn lens: an amber ring that turns teal with a tick once the camera is on. */
const LensBadge = ({ on }: { on: boolean }) => (
    <View
        style={{
            background: colors.surfaceRaised,
            borderColor: on ? colors.accent : colors.primary,
            cornerRadius: LENS_SIZE / 2,
        }}
        layout={{
            width: LENS_SIZE,
            height: LENS_SIZE,
            borderWidth: 3,
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 8,
        }}
    >
        {on ? (
            <Text
                color={colors.accent}
                fontSize={26}
                fontWeight="bold"
                numberOfLines={1}
                iosRenderer="core-text"
            >
                ✓
            </Text>
        ) : (
            <View
                style={{
                    background: colors.background,
                    borderColor: colors.borderStrong,
                    cornerRadius: 14,
                }}
                layout={{ width: 28, height: 28, borderWidth: 2 }}
            />
        )}
    </View>
);

const Sparkle = () => (
    <Text
        color={colors.primary}
        fontSize={24}
        numberOfLines={1}
        iosRenderer="core-text"
    >
        ✦
    </Text>
);
