import { useCallback, useEffect, useState } from "react";
import { useCamera } from "@/cameras";
import type { ScanListing } from "../types";
import { syncCloudScans } from "./cloudSync";
import { getScanStore } from "./getScanStore";

/**
 * The library: scans recorded on this device plus the user's scans in the cloud. It shows what is saved
 * straight away, then refreshes from the service and updates in place. A refresh that fails leaves the saved
 * list on screen and reports the problem.
 */
export const useScans = () => {
    const camera = useCamera();
    const [data, setData] = useState<ScanListing[]>();
    const [loadError, setLoadError] = useState<unknown>();
    const [syncing, setSyncing] = useState(true);
    const [syncFailed, setSyncFailed] = useState(false);

    const load = useCallback(async () => {
        try {
            const store = await getScanStore();
            setData(
                await store.listLibrary((path) =>
                    camera.recordingExists(path),
                ),
            );
            setLoadError(undefined);
        } catch (error) {
            setLoadError(error);
        }
    }, [camera]);

    useEffect(() => {
        let active = true;
        void load();
        setSyncing(true);
        syncCloudScans().then(
            async () => {
                if (!active) {
                    return;
                }
                setSyncFailed(false);
                await load();
                setSyncing(false);
            },
            () => {
                if (active) {
                    setSyncFailed(true);
                    setSyncing(false);
                }
            },
        );
        return () => {
            active = false;
        };
    }, [load]);

    return {
        data,
        isLoading: data === undefined && loadError === undefined,
        isError: loadError !== undefined,
        error: loadError,
        syncing,
        syncFailed,
    };
};
