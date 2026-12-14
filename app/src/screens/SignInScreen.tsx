import { Text, View } from "nitro-ui-renderer";
import { SplatArt, Wordmark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { ScreenView } from "@/components/ScreenView";
import { signIn } from "@/auth/session";
import { useSession } from "@/auth/useSession";
import { usingPlaceholderConfig } from "@/configCheck";
import { theme } from "@/theme";

const { colors } = theme;

export const SignInScreen = () => {
    const { busy, error } = useSession();

    return (
        <ScreenView>
            <View
                layout={{
                    flex: 1,
                    paddingHorizontal: 24,
                    justifyContent: "center",
                }}
            >
                <View layout={{ alignItems: "center", marginBottom: 8 }}>
                    <SplatArt size={200} />
                </View>
                <Wordmark size={36} showMark={false} />
                <Text
                    color={colors.text}
                    fontSize={30}
                    fontWeight="bold"
                    layout={{ marginTop: 16 }}
                    iosRenderer="label"
                >
                    Sign in to continue.
                </Text>
                <Text
                    color={colors.textMuted}
                    fontSize={16}
                    lineHeight={24}
                    layout={{ marginTop: 12, marginBottom: 28 }}
                    iosRenderer="label"
                >
                    Your scans follow your account, so the same splats show up
                    on every device you sign in on.
                </Text>
                <Button
                    title={busy ? "Opening sign-in…" : "Continue with Google"}
                    disabled={busy || usingPlaceholderConfig}
                    onPress={() => void signIn()}
                />
                {usingPlaceholderConfig && (
                    <Text
                        color={colors.dangerText}
                        fontSize={14}
                        lineHeight={20}
                        layout={{ marginTop: 16 }}
                        iosRenderer="label"
                    >
                        This build has placeholder settings, so it cannot reach
                        the service. On the Mac, run `bun run config:write` in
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
            </View>
        </ScreenView>
    );
};
