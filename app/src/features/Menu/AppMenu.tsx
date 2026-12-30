import {
    Image,
    ScrollView,
    ScrollViewContent,
    Text,
    useSafeAreaInsets,
    View,
} from "nitro-ui-renderer";
import { Wordmark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Pressable } from "@/components/Pressable";
import { signOut } from "@/auth/session";
import { useSession } from "@/auth/useSession";
import { replayOnboarding } from "@/features/Onboarding/onboarding";
import { useScans } from "@/features/Scans/api/useScans";
import { displayName, formatShortDate } from "@/features/Scans/format";
import {
    ScanThumbnail,
    useRemoteImage,
} from "@/features/Scans/ScansList/ScanThumbnail";
import type { ScanListing } from "@/features/Scans/types";
import { useRootNavigation } from "@/navigation/types";
import { StyleSheet } from "@/StyleSheet";
import { theme } from "@/theme";

const { colors } = theme;
const RECENT_COUNT = 8;

/** The drawer's contents: recent scans, the way to a new scan, and the signed-in account. */
export const AppMenu = ({
    cameraAvailable,
    onClose,
}: {
    cameraAvailable: boolean;
    onClose: () => void;
}) => {
    const navigation = useRootNavigation();
    const insets = useSafeAreaInsets();
    const { email, picture, busy } = useSession();
    // Closes first, so the drawer springs shut while the next screen pushes in.
    const go = (navigate: () => void) => {
        onClose();
        navigate();
    };

    return (
        <View
            layout={{
                flex: 1,
                paddingTop: insets.top + 16,
                paddingBottom: insets.bottom + 16,
                paddingLeft: insets.left + 20,
                paddingRight: 20,
            }}
        >
            <Wordmark size={22} />
            {cameraAvailable ? (
                <>
                    <Text
                        {...text.section}
                        numberOfLines={1}
                        iosRenderer="core-text"
                    >
                        Recent scans
                    </Text>
                    <RecentScans
                        onOpen={(id) =>
                            go(() => navigation.navigate("Review", { id }))
                        }
                    />
                    <View layout={{ marginTop: 16 }}>
                        <Button
                            title="New scan"
                            onPress={() =>
                                go(() => navigation.navigate("Scan"))
                            }
                        />
                    </View>
                    <View layout={{ flexDirection: "row", marginTop: 4 }}>
                        <MenuLink
                            title="All scans"
                            onPress={() =>
                                go(() => navigation.navigate("Scans"))
                            }
                        />
                        <MenuLink
                            title="Your photos"
                            onPress={() =>
                                go(() => navigation.navigate("Photos"))
                            }
                        />
                    </View>
                </>
            ) : (
                <View layout={{ flex: 1 }} />
            )}
            <MenuLink
                title="Replay intro"
                muted
                onPress={() => go(replayOnboarding)}
            />
            {email !== undefined && (
                <View {...styles.account}>
                    <ProfilePhoto url={picture} />
                    <Text
                        color={colors.textSubtle}
                        fontSize={13}
                        layout={{ flex: 1, marginRight: 8 }}
                        numberOfLines={1}
                        iosRenderer="core-text"
                    >
                        {email}
                    </Text>
                    <MenuLink
                        title={busy ? "Signing out…" : "Sign out"}
                        disabled={busy}
                        onPress={() => void signOut()}
                    />
                </View>
            )}
        </View>
    );
};

const RecentScans = ({ onOpen }: { onOpen: (id: string) => void }) => {
    const { data, isLoading, isError } = useScans();
    const recent = (data ?? []).slice(0, RECENT_COUNT);
    const empty = isLoading
        ? "Loading…"
        : isError
          ? "Your scans could not be loaded."
          : recent.length === 0
            ? "No scans yet."
            : undefined;

    return (
        <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
            <ScrollViewContent>
                {empty !== undefined ? (
                    <Text
                        color={colors.textMuted}
                        fontSize={15}
                        layout={{ marginTop: 8 }}
                        iosRenderer="label"
                    >
                        {empty}
                    </Text>
                ) : (
                    recent.map((scan) => (
                        <ScanRow key={scan.id} scan={scan} onOpen={onOpen} />
                    ))
                )}
            </ScrollViewContent>
        </ScrollView>
    );
};

const THUMB_WIDTH = 56;
const THUMB_HEIGHT = 42;

const ScanRow = ({
    scan,
    onOpen,
}: {
    scan: ScanListing;
    onOpen: (id: string) => void;
}) => {
    const openable = scan.available || scan.cloudOnly;
    return (
        <Pressable
            disabled={!openable}
            onPress={() => onOpen(scan.id)}
            {...styles.row}
        >
            <View {...styles.thumb}>
                <ScanThumbnail
                    id={scan.id}
                    url={scan.thumb_url}
                    version={scan.thumb_version}
                    dimmed={!openable}
                    width={THUMB_WIDTH}
                    height={THUMB_HEIGHT}
                />
            </View>
            <View layout={{ flex: 1 }}>
                <Text
                    color={colors.text}
                    fontSize={16}
                    fontWeight="semibold"
                    numberOfLines={1}
                    iosRenderer="core-text"
                >
                    {displayName(scan)}
                </Text>
                <Text
                    color={colors.textMuted}
                    fontSize={13}
                    numberOfLines={1}
                    layout={{ marginTop: 2 }}
                    iosRenderer="core-text"
                >
                    {formatShortDate(scan.created_at)}
                </Text>
            </View>
        </Pressable>
    );
};

const MenuLink = ({
    title,
    onPress,
    disabled = false,
    muted = false,
}: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
    muted?: boolean;
}) => (
    <Pressable
        onPress={onPress}
        disabled={disabled}
        style={{ opacity: disabled ? 0.5 : 1 }}
        layout={{ paddingVertical: 12, paddingRight: 20 }}
    >
        <Text
            color={muted ? colors.textMuted : colors.text}
            fontSize={15}
            fontWeight="medium"
            numberOfLines={1}
            iosRenderer="core-text"
        >
            {title}
        </Text>
    </Pressable>
);

const PHOTO_SIZE = 28;

/** The Google account's photo, downloaded once; nothing shows until it arrives or without one. */
const ProfilePhoto = ({ url }: { url: string | undefined }) => {
    const photo = useRemoteImage(`profile:${url ?? ""}`, url);
    if (!photo) {
        return null;
    }
    return (
        <View {...styles.photo}>
            <Image
                image={photo}
                resizeMode="cover"
                isUserInteractionEnabled={false}
                layout={{ width: PHOTO_SIZE, height: PHOTO_SIZE }}
            />
        </View>
    );
};

const text = {
    section: {
        color: colors.textSubtle,
        fontSize: 13,
        fontWeight: "semibold" as const,
        layout: { marginTop: 28, marginBottom: 8 },
    },
};

const styles = StyleSheet.create({
    row: {
        layout: {
            flexDirection: "row",
            alignItems: "center",
            paddingVertical: 8,
        },
    },
    thumb: {
        style: { cornerRadius: theme.radii.sm, background: colors.surface },
        layout: {
            width: THUMB_WIDTH,
            height: THUMB_HEIGHT,
            overflow: "hidden",
            marginRight: 12,
        },
    },
    account: {
        style: { borderColor: colors.border },
        layout: {
            flexDirection: "row",
            alignItems: "center",
            marginTop: 12,
            paddingTop: 8,
            borderTopWidth: 1,
        },
    },
    photo: {
        style: {
            cornerRadius: PHOTO_SIZE / 2,
            background: colors.surfaceRaised,
        },
        layout: {
            width: PHOTO_SIZE,
            height: PHOTO_SIZE,
            overflow: "hidden",
            marginRight: 10,
        },
    },
});
