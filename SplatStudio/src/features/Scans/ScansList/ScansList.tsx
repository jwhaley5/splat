import { ScrollView, ScrollViewContent, Text } from "nitro-ui-renderer";
import { EmptyState } from "@/components/Brand";
import { theme } from "@/theme";
import { useScans } from "../api/useScans";
import type { ScanListing } from "../types";
import { ScanCard } from "./ScanCard";

const { colors } = theme;

const summary = (scans: ScanListing[]) => {
    const ready = scans.filter((scan) => scan.remote_state === "ready").length;
    const count = `${scans.length} ${scans.length === 1 ? "scan" : "scans"}`;
    return ready > 0 ? `${count}  ·  ${ready} ready` : count;
};

export const ScansList = () => {
    const { data, isLoading, isError, error, syncing, syncFailed } =
        useScans();

    return (
        <ScrollView layout={{ flex: 1 }}>
            <ScrollViewContent
                layout={{
                    paddingHorizontal: 20,
                    paddingTop: 8,
                    paddingBottom: 32,
                }}
            >
                {isLoading && (
                    <Text color={colors.textMuted}>Loading scans…</Text>
                )}
                {isError && (
                    <Text color={colors.dangerText}>{String(error)}</Text>
                )}
                {data?.length === 0 && (
                    <EmptyState
                        title="No scans yet"
                        hint="Choose Capture from the menu and record a scan. It will show up here."
                    />
                )}
                {data && data.length > 0 && (
                    <Text
                        color={colors.textMuted}
                        fontSize={13}
                        layout={{ marginBottom: 12, marginLeft: 4 }}
                    >
                        {summary(data)}
                        {syncing ? "  ·  Refreshing…" : ""}
                    </Text>
                )}
                {syncFailed && (
                    <Text
                        color={colors.dangerText}
                        fontSize={13}
                        layout={{ marginBottom: 12, marginLeft: 4 }}
                    >
                        Couldn't refresh from the cloud. Showing what is saved
                        on this device.
                    </Text>
                )}
                {data?.map((scan) => (
                    <ScanCard key={scan.id} scan={scan} />
                ))}
            </ScrollViewContent>
        </ScrollView>
    );
};
