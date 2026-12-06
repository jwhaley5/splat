import { ScrollView, ScrollViewContent, Text } from "nitro-ui-renderer";
import { EmptyState } from "@/components/Brand";
import { theme } from "@/theme";
import { useScans } from "../api/useScans";
import { ScanCard } from "./ScanCard";

const { colors } = theme;

export const ScansList = () => {
    const { data, isLoading, isError, error } = useScans();

    return (
        <ScrollView layout={{ flex: 1 }}>
            <ScrollViewContent layout={{ paddingHorizontal: 24 }}>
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
                {data?.map((scan) => (
                    <ScanCard key={scan.id} scan={scan} />
                ))}
            </ScrollViewContent>
        </ScrollView>
    );
};
