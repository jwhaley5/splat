import { useCallback, useEffect, useState } from "react";
import { type Api, SignedOutError } from "../api";
import { BUSY_STATES } from "./format";
import type { ScanSummary } from "./types";

// A job moves through its stages over minutes, so a slower poll would still feel live.
const POLL_MS = 15_000;

export type ScanRow = ScanSummary & { message?: string };

export type ScansState =
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; scans: ScanRow[]; refreshedAt: Date };

/** The signed-in user's scans, newest first, with the job's message for scans still running or failed. */
export const useScans = (api: Api) => {
    const [state, setState] = useState<ScansState>({ status: "loading" });

    const load = useCallback(async () => {
        try {
            const scans = await api.listScans();
            // The list carries no job message; only running or failed scans need one, so ask just for those.
            const rows = await Promise.all(
                scans.map(async (scan): Promise<ScanRow> => {
                    if (!BUSY_STATES.has(scan.state) && scan.state !== "failed") {
                        return scan;
                    }
                    const status = await api.scanStatus(scan.id).catch(() => undefined);
                    return { ...scan, message: status?.message };
                }),
            );
            setState({ status: "ready", scans: rows, refreshedAt: new Date() });
        } catch (error) {
            if (error instanceof SignedOutError) {
                return; // the session listener shows the sign-in screen
            }
            setState({ status: "error", message: error instanceof Error ? error.message : String(error) });
        }
    }, [api]);

    useEffect(() => {
        void load();
    }, [load]);

    const busy = state.status === "ready" && state.scans.some((scan) => BUSY_STATES.has(scan.state));
    useEffect(() => {
        if (!busy) {
            return;
        }
        const timer = window.setInterval(() => void load(), POLL_MS);
        return () => window.clearInterval(timer);
    }, [busy, load]);

    return { state, reload: load, busy };
};
