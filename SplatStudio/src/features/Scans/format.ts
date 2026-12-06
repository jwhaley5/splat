import type { ScanStatus } from "./types";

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
