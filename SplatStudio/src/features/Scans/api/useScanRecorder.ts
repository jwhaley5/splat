import { useEffect, useRef, useState } from "react";
import type { Camera } from "app-camera";
import { useRootNavigation } from "@/navigation/types";
import type { RecordingEvent } from "../types";
import { getScanStore } from "./getScanStore";
import { uploadScan } from "./uploadScan";

export type RecorderPhase =
    "idle" | "starting" | "recording" | "saving" | "failed";

const newScanId = () =>
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const markFailed = async (id: string, error: unknown) => {
    try {
        await (await getScanStore()).markFailed(id, error);
    } catch {
        // The original error is what the user needs to see.
    }
};

const startUpload = async (camera: Camera, id: string) => {
    try {
        const scan = await (await getScanStore()).get(id);
        if (scan) {
            await uploadScan(camera, scan);
        }
    } catch {
        // uploadScan already recorded the failure for the Review screen.
    }
};

export const useScanRecorder = (camera: Camera) => {
    const navigation = useRootNavigation();
    const [phase, setPhase] = useState<RecorderPhase>("idle");
    const [failure, setFailure] = useState("");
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
                    if (event.type === "finished") {
                        changePhase("idle");
                        void startUpload(camera, event.id);
                        navigation.navigate("Review", { id: event.id });
                    } else {
                        fail(event.message ?? "Recording failed.");
                    }
                })
                .catch((error) =>
                    fail(`Could not save scan status: ${String(error)}`),
                );
        };
        return () => {
            camera.onTrackingChange = undefined;
            camera.onRecordingEvent = undefined;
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

    return { phase, tracking, failure, start, finish };
};
