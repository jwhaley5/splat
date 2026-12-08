import type { ScanStatusDetail } from "./types";

// Mirrors SplatStudio/src/features/Scans/timeline.ts so the web and the phone show the same timeline.

export type TimelineRow = {
    key: string;
    label: string;
    status: "done" | "running" | "pending" | "failed";
    seconds: number | null;
};

const STAGE_ORDER = ["download", "frames", "colmap", "train", "upload"];

const STAGE_LABELS: Record<string, string> = {
    download: "Downloading the video",
    frames: "Choosing sharp frames",
    colmap: "Working out camera positions",
    train: "Training the splat",
    upload: "Saving the splat",
};

const seconds = (from: string, to: string | number) => {
    const end = typeof to === "number" ? to : Date.parse(to);
    return Math.max(0, Math.round((end - Date.parse(from)) / 1000));
};

/** What happened, and how long each part took, for the scan's cloud processing. */
export const buildTimeline = (status: ScanStatusDetail, now: number): TimelineRow[] => {
    const stages = status.stages ?? [];
    const rows: TimelineRow[] = [];
    const processing = status.state === "queued" || status.state === "processing";
    const firstStart = stages[0]?.startedAt;

    if (status.uploadedAt && (firstStart || processing)) {
        rows.push({
            key: "queue",
            label: "Waiting for a GPU",
            status: firstStart ? "done" : "running",
            seconds: seconds(status.uploadedAt, firstStart ?? now),
        });
    }
    for (const name of STAGE_ORDER) {
        const timing = stages.find((stage) => stage.stage === name);
        const label = STAGE_LABELS[name];
        if (!timing) {
            if (status.state === "processing") {
                rows.push({ key: name, label, status: "pending", seconds: null });
            }
            continue;
        }
        rows.push({
            key: name,
            label,
            status: timing.failed ? "failed" : timing.endedAt ? "done" : "running",
            seconds: seconds(timing.startedAt, timing.endedAt ?? now),
        });
    }
    return rows;
};

export const totalSeconds = (status: ScanStatusDetail, now: number): number | null => {
    if (!status.uploadedAt) {
        return null;
    }
    const last = status.stages?.[status.stages.length - 1];
    const finished = status.state === "ready" || status.state === "failed";
    return seconds(status.uploadedAt, finished && last?.endedAt ? last.endedAt : now);
};
