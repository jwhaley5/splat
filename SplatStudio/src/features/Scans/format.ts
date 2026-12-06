import type { RemoteState, ScanStatus } from "./types";

export const formatDuration = (seconds: number | null) => {
    if (seconds === null) {
        return "";
    }
    const whole = Math.max(0, Math.round(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

export const formatDate = (iso: string) => new Date(iso).toLocaleString();

export const statusLabels: Record<ScanStatus, string> = {
    recording: "Recording",
    finalizing: "Saving",
    complete: "Complete",
    interrupted: "Interrupted",
    failed: "Failed",
};

export const remoteLabel = (
    state: RemoteState,
    message: string | undefined,
): string => {
    switch (state) {
        case "not_uploaded":
            return "Not uploaded yet";
        case "uploading":
            return "Uploading…";
        case "queued":
            return "Waiting for a GPU…";
        case "processing":
            return message ?? "Building your splat…";
        case "ready":
            return "Splat ready";
        case "upload_failed":
        case "failed":
            return message ?? "Processing failed";
    }
};

export const formatElapsed = (totalSeconds: number): string => {
    const whole = Math.max(0, Math.round(totalSeconds));
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    if (hours > 0) {
        return `${hours}h ${String(minutes).padStart(2, "0")}m`;
    }
    if (minutes > 0) {
        return `${minutes}m ${String(secs).padStart(2, "0")}s`;
    }
    return `${secs}s`;
};
