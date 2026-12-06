import { useEffect, useRef, useState } from "react";
import { useScanCamera } from "@/cameras";
import { useRootNavigation } from "@/navigation/types";
import type { RecordingEvent } from "../types";
import { getScanStore } from "./getScanStore";

export type RecorderPhase =
    | "idle"
    | "starting"
    | "recording"
    | "saving"
    | "failed";

const NORMAL_CAMERA_STATUS = new Set(["Starting camera…", "Ready to scan."]);

const newScanId = () =>
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const markFailed = async (id: string, error: unknown) => {
    const store = await getScanStore();
    await store.transition(id, "recording", "failed", null, String(error));
};

const persistRecordingEvent = async (event: RecordingEvent) => {
    const store = await getScanStore();
    const scan = await store.get(event.id);
    if (!scan) {
        throw new Error("Scan not found");
    }

    if (event.type === "finished") {
        if (scan.status === "recording") {
            await store.transition(event.id, "recording", "finalizing");
        }
        await store.transition(
            event.id,
            "finalizing",
            "complete",
            event.duration ?? null,
        );
        return;
    }

    await store.transition(
        event.id,
        scan.status,
        event.type === "interrupted" ? "interrupted" : "failed",
        null,
        event.message ?? "Recording failed.",
    );
};

export const useScanRecorder = () => {
    const camera = useScanCamera();
    const navigation = useRootNavigation();
    const [phase, setPhase] = useState<RecorderPhase>("idle");
    const [scanId, setScanId] = useState<string>();
    const [failure, setFailure] = useState("");
    const [cameraStatus, setCameraStatus] = useState("Starting camera…");
    const [tracking, setTracking] = useState("initializing");
    const phaseRef = useRef<RecorderPhase>("idle");

    const changePhase = (next: RecorderPhase) => {
        phaseRef.current = next;
        setPhase(next);
    };

    const fail = (message: string) => {
        changePhase("failed");
        setFailure(message);
    };

    useEffect(() => {
        camera.onStatusChange = setCameraStatus;
        camera.onTrackingChange = setTracking;
        camera.onRecordingEvent = (data) => {
            const event: RecordingEvent = JSON.parse(data);
            if (event.type === "started") {
                changePhase("recording");
                return;
            }
            persistRecordingEvent(event)
                .then(() => {
                    if (event.type === "finished") {
                        changePhase("idle");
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
            camera.onStatusChange = undefined;
            camera.onTrackingChange = undefined;
            camera.onRecordingEvent = undefined;
        };
    }, [camera, navigation]);

    const start = async () => {
        if (phaseRef.current !== "idle" && phaseRef.current !== "failed") {
            return;
        }
        changePhase("starting");
        setFailure("");
        const id = newScanId();
        try {
            const store = await getScanStore();
            await store.create(
                id,
                `Scan ${new Date().toLocaleString()}`,
                new Date().toISOString(),
            );
            setScanId(id);
            camera.startRecording(id);
        } catch (error) {
            await markFailed(id, error).catch(() => undefined);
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
            if (scanId) {
                markFailed(scanId, error).catch(() => undefined);
            }
            fail(`Could not finish scan: ${String(error)}`);
        }
    };

    const cameraProblem =
        phase === "idle" && !NORMAL_CAMERA_STATUS.has(cameraStatus)
            ? cameraStatus
            : "";

    return {
        phase,
        tracking,
        problem: failure || cameraProblem,
        start,
        finish,
    };
};
