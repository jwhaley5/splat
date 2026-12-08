import { useCallback, useEffect, useState } from "react";
import { type Api, SignedOutError } from "../api";
import { BUSY_STATES } from "./format";
import type { ScanDetails } from "./types";

const POLL_MS = 15_000;

export type DetailsState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; details: ScanDetails };

/** One scan's details, fetched when the page opens and again while its job runs. */
export const useScanDetails = (api: Api, id: string) => {
    const [state, setState] = useState<DetailsState>({ status: "loading" });

    const load = useCallback(async () => {
        try {
            setState({ status: "ready", details: await api.scanDetails(id) });
        } catch (error) {
            if (error instanceof SignedOutError) {
                return; // the session listener shows the sign-in screen
            }
            setState({ status: "error", message: error instanceof Error ? error.message : String(error) });
        }
    }, [api, id]);

    useEffect(() => {
        setState({ status: "loading" });
        void load();
    }, [load]);

    const busy = state.status === "ready" && BUSY_STATES.has(state.details.status.state);
    useEffect(() => {
        if (!busy) {
            return;
        }
        const timer = window.setInterval(() => void load(), POLL_MS);
        return () => window.clearInterval(timer);
    }, [busy, load]);

    return { state, reload: load };
};
