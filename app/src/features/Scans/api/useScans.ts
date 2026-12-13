import { useCallback, useEffect, useRef, useState } from "react";
import { useCamera } from "@/cameras";
import type { ScanListing } from "../types";
import { accountReady } from "./accountScope";
import { syncCloudScans } from "./cloudSync";
import { getScanStore } from "./getScanStore";
import { subscribeLibrary } from "./libraryEvents";
import { scanFileExists } from "../room";

/**
 * The library: scans recorded on this device plus the user's scans in the cloud. It shows what is saved
 * straight away, then refreshes from the service and updates in place. A refresh that fails leaves the saved
 * list on screen and reports the problem. It reloads whenever the library changes, for example after a rename
 * made on another screen.
 */
export const useScans = () => {
    const camera = useCamera();
    const [data, setData] = useState<ScanListing[]>();
    const [loadError, setLoadError] = useState<unknown>();
    const [syncing, setSyncing] = useState(true);
    const [syncFailed, setSyncFailed] = useState(false);
    const latest = useRef(0);

    const load = useCallback(async () => {
        const mine = ++latest.current;
        try {
            await accountReady();
            const store = await getScanStore();
            const list = await store.listLibrary((path, kind) =>
                scanFileExists(camera, kind, path),
            );
            if (mine === latest.current) {
                setData(list);
                setLoadError(undefined);
            }
        } catch (error) {
            if (mine === latest.current) {
                setLoadError(error);
            }
        }
    }, [camera]);

    useEffect(() => {
        let active = true;
        void load();
        const unsubscribe = subscribeLibrary(() => {
            if (active) {
                void load();
            }
        });
        setSyncing(true);
        syncCloudScans().then(
            () => {
                if (active) {
                    setSyncFailed(false);
                    setSyncing(false);
                }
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
            latest.current += 1;
            unsubscribe();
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
