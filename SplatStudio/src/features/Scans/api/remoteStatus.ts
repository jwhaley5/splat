import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { RemoteState, RoomDimensions, Scan } from "../types";
import { getScanStore } from "./getScanStore";
import {
    fetchRemoteStatus,
    type RemoteStatus,
    type StageTiming,
} from "./scanApi";

export type RemoteView = {
    state: RemoteState;
    stage?: string;
    message?: string;
    splatUrl?: string;
    draftUrl?: string;
    draftStep?: number;
    updatedAt?: string;
    uploadedAt?: string;
    stages?: StageTiming[];
    dimensions?: RoomDimensions;
    registeredRatio?: number;
    previewUrl?: string;
};

const POLL_MS = 5000;
const POLLED: RemoteState[] = ["queued", "processing"];
const FROM_CLOUD: RemoteState[] = ["queued", "processing", "ready", "failed"];

const views = new Map<string, RemoteView>();
const listeners = new Set<() => void>();

/** Forgets every scan's live cloud state, for when a different account signs in. */
export const clearRemoteViews = () => {
    views.clear();
    listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

/** Saves a scan's cloud state and tells every screen that shows it. */
export const setRemote = async (id: string, view: RemoteView) => {
    views.set(id, view);
    listeners.forEach((listener) => listener());
    try {
        await (
            await getScanStore()
        ).setRemote(id, view.state, view.stage ?? null, view.message ?? null);
    } catch (error) {
        // A scan recorded on another device has no row here; its state lives in the saved cloud list.
        if (!String(error).includes("Scan not found")) {
            throw error;
        }
    }
};

const seed = (scan: Scan): RemoteView => ({
    state: scan.remote_state,
    stage: scan.remote_stage ?? undefined,
    message: scan.remote_message ?? undefined,
});

const toView = (status: RemoteStatus): RemoteView | undefined =>
    FROM_CLOUD.includes(status.state as RemoteState)
        ? {
              state: status.state as RemoteState,
              stage: status.stage,
              message: status.message,
              splatUrl: status.splatUrl,
              draftUrl: status.draftUrl,
              draftStep: status.draftStep,
              updatedAt: status.updatedAt,
              dimensions: status.dimensions ?? undefined,
              uploadedAt: status.uploadedAt,
              stages: status.stages,
              registeredRatio: status.registeredRatio,
              previewUrl: status.previewUrl,
          }
        : undefined;

/** The live cloud state of a scan. Polls the scan service while it is queued or processing. */
export const useRemoteStatus = (
    scan: Scan,
    { details = true }: { details?: boolean } = {},
): RemoteView => {
    const fallback = useMemo(() => seed(scan), [scan]);
    const view = useSyncExternalStore(
        subscribe,
        () => views.get(scan.id) ?? fallback,
    );
    const finished = view.state === "ready" || view.state === "failed";
    // Only the review screen needs a finished scan's links and timeline. A list of cards should not ask for each.
    const needsUrl =
        details &&
        ((view.state === "ready" && !view.splatUrl) ||
            (finished && !view.stages));
    const polling = POLLED.includes(view.state);

    useEffect(() => {
        if (!polling && !needsUrl) {
            return;
        }
        let active = true;
        let inFlight = false;
        const poll = async () => {
            if (inFlight) {
                return;
            }
            inFlight = true;
            try {
                const next = toView(await fetchRemoteStatus(scan.id));
                if (active && next) {
                    await setRemote(scan.id, next);
                }
            } catch {
                // The next tick tries again.
            } finally {
                inFlight = false;
            }
        };
        void poll();
        const timer = polling ? setInterval(poll, POLL_MS) : undefined;
        return () => {
            active = false;
            if (timer) {
                clearInterval(timer);
            }
        };
    }, [scan.id, polling, needsUrl]);

    return view;
};
