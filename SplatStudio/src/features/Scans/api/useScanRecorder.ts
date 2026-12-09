import { useEffect, useRef, useState } from "react";
import type { Camera } from "app-camera";
import { useRootNavigation } from "@/navigation/types";
import type { RecordingEvent } from "../types";
import { getScanStore } from "./getScanStore";
import {
    offersFloorPlan,
    onFloorPlanEnd,
    recordingPath,
} from "./floorPlan";

export type RecorderPhase =
    | "idle"
    | "starting"
    | "recording"
    | "saving"
    | "offer"
    | "mapping"
    | "failed";

const newScanId = () =>
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const markFailed = async (id: string, error: unknown) => {
    try {
        await (await getScanStore()).markFailed(id, error);
    } catch {
        // The original error is what the user needs to see.
    }
};

export const useScanRecorder = (camera: Camera) => {
    const navigation = useRootNavigation();
    const [phase, setPhase] = useState<RecorderPhase>("idle");
    const [failure, setFailure] = useState("");
    const [offerError, setOfferError] = useState("");
    const [tracking, setTracking] = useState("initializing");
    // Native callbacks outlive renders, so they read the phase and scan from refs.
    const phaseRef = useRef<RecorderPhase>("idle");
    const scanIdRef = useRef<string | undefined>(undefined);

    const changePhase = (next: RecorderPhase) => {
        phaseRef.current = next;
        setPhase(next);
    };

    const fail = (message: string) => {
        changePhase("failed");
        setFailure(message);
    };

    // The scan is held on this phone until the owner sends it from Review, so leaving here never uploads anything.
    const leaveForReview = (id: string) => {
        changePhase("idle");
        navigation.navigate("Review", { id });
    };

    useEffect(() => {
        camera.onTrackingChange = setTracking;
        camera.onRecordingEvent = (data) => {
            const event: RecordingEvent = JSON.parse(data);
            if (event.type === "started") {
                changePhase("recording");
                return;
            }
            getScanStore()
                .then((store) => store.applyRecordingEvent(event))
                .then(() => {
                    if (event.type !== "finished") {
                        fail(event.message ?? "Recording failed.");
                        return;
                    }
                    scanIdRef.current = event.id;
                    if (offersFloorPlan(event, camera.floorPlanAvailable())) {
                        setOfferError("");
                        changePhase("offer");
                        return;
                    }
                    leaveForReview(event.id);
                })
                .catch((error) =>
                    fail(`Could not save scan status: ${String(error)}`),
                );
        };
        return () => {
            camera.onTrackingChange = undefined;
            camera.onRecordingEvent = undefined;
            camera.onFloorPlanEvent = undefined;
        };
    }, [camera, navigation]);

    const start = async (label?: string) => {
        if (phaseRef.current !== "idle" && phaseRef.current !== "failed") {
            return;
        }
        changePhase("starting");
        setFailure("");
        const id = newScanId();
        scanIdRef.current = id;
        try {
            const store = await getScanStore();
            await store.create(
                id,
                `Scan ${new Date().toLocaleString()}${label ? ` (${label})` : ""}`,
                new Date().toISOString(),
            );
            camera.startRecording(id);
        } catch (error) {
            await markFailed(id, error);
            fail(`Could not start scan: ${String(error)}`);
        }
    };

    const finish = () => {
        if (phaseRef.current !== "recording") {
            return;
        }
        changePhase("saving");
        try {
            camera.stopRecording();
        } catch (error) {
            if (scanIdRef.current) {
                void markFailed(scanIdRef.current, error);
            }
            fail(`Could not finish scan: ${String(error)}`);
        }
    };

    /** Maps the floor plan for the scan just walked. The pass's one outcome sends the owner on to Review. */
    const mapNow = () => {
        const id = scanIdRef.current;
        if (phaseRef.current !== "offer" || id === undefined) {
            return;
        }
        setOfferError("");
        changePhase("mapping");
        camera.onFloorPlanEvent = onFloorPlanEnd(id, () => leaveForReview(id));
        try {
            camera.startFloorPlanPass(id, recordingPath(id));
        } catch (error) {
            camera.onFloorPlanEvent = undefined;
            changePhase("offer");
            setOfferError(`Could not map the floor plan: ${String(error)}`);
        }
    };

    const notNow = () => {
        const id = scanIdRef.current;
        if (phaseRef.current !== "offer" || id === undefined) {
            return;
        }
        leaveForReview(id);
    };

    return {
        phase,
        tracking,
        failure,
        offerError,
        start,
        finish,
        mapNow,
        notNow,
    };
};
