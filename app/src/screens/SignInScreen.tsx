import { Text, View } from "nitro-ui-renderer";
import { Wordmark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { FadeIn } from "@/components/FadeIn";
import { SplatStage, useSampleSplat } from "@/components/SplatStage";
import { signIn } from "@/auth/session";
import { useSession } from "@/auth/useSession";
import { usingPlaceholderConfig } from "@/configCheck";
import { theme } from "@/theme";

const { colors } = theme;

/** The first thing anyone sees: the sample room condenses out of sparks while the words settle in under it. */
export const SignInScreen = () => {
    const { busy, error } = useSession();
    const showcase = useSampleSplat({ assemble: true });

    return (
        <SplatStage
            splatView={showcase}
            top={
                <View layout={{ flex: 1, alignItems: "center" }}>
                    <Wordmark size={18} />
                </View>
            }
        >
            <FadeIn delay={0.9}>
                <Text
                    color={colors.text}
                    fontSize={40}
                    fontWeight="bold"
                    iosRenderer="label"
                >
                    Places, kept in 3D.
                </Text>
            </FadeIn>
            <FadeIn delay={1.05}>
                <Text
                    color={colors.textMuted}
                    fontSize={16}
                    lineHeight={24}
                    layout={{ marginTop: 12 }}
                    iosRenderer="label"
                >
                    Capture a space by moving through it. Return to it whenever
                    you like.
                </Text>
            </FadeIn>
            <FadeIn delay={1.2} layout={{ marginTop: 28 }}>
                <Button
                    title={busy ? "Opening sign-in…" : "Continue with Google"}
                    disabled={busy || usingPlaceholderConfig}
                    onPress={() => void signIn()}
                />
                <Text
                    color={colors.textSubtle}
                    fontSize={13}
                    lineHeight={18}
                    layout={{ marginTop: 14 }}
                    iosRenderer="label"
                >
                    Your library stays with your account, on every device you
                    sign in on.
                </Text>
            </FadeIn>
            {usingPlaceholderConfig && (
                <Text
                    color={colors.dangerText}
                    fontSize={14}
                    lineHeight={20}
                    layout={{ marginTop: 16 }}
                    iosRenderer="label"
                >
                    This build has placeholder settings, so it cannot reach the
                    service. On the Mac, run `bun run config:write` in
                    SplatStudio, then build again.
                </Text>
            )}
            {error !== undefined && (
                <Text
                    color={colors.dangerText}
                    fontSize={14}
                    lineHeight={20}
                    layout={{ marginTop: 16 }}
                    iosRenderer="label"
                >
                    {error}
                </Text>
            )}
        </SplatStage>
    );
};
