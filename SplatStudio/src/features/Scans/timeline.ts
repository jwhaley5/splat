import type { RemoteView } from "./api/remoteStatus";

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
export const buildTimeline = (view: RemoteView, now: number): TimelineRow[] => {
    const stages = view.stages ?? [];
    const rows: TimelineRow[] = [];
    const processing = view.state === "queued" || view.state === "processing";
    const firstStart = stages[0]?.startedAt;

    if (view.uploadedAt && (firstStart || processing)) {
        rows.push({
            key: "queue",
            label: "Waiting for a GPU",
            status: firstStart ? "done" : "running",
            seconds: seconds(view.uploadedAt, firstStart ?? now),
        });
    }

    for (const name of STAGE_ORDER) {
        const timing = stages.find((stage) => stage.stage === name);
        const label = STAGE_LABELS[name];
        if (!timing) {
            if (view.state === "processing") {
                rows.push({
                    key: name,
                    label,
                    status: "pending",
                    seconds: null,
                });
            }
            continue;
        }
        rows.push({
            key: name,
            label,
            status: timing.failed
                ? "failed"
                : timing.endedAt
                  ? "done"
                  : "running",
            seconds: seconds(timing.startedAt, timing.endedAt ?? now),
        });
    }
    return rows;
};

export const totalSeconds = (view: RemoteView, now: number): number | null => {
    if (!view.uploadedAt) {
        return null;
    }
    const last = view.stages?.[view.stages.length - 1];
    const finished = view.state === "ready" || view.state === "failed";
    return seconds(
        view.uploadedAt,
        finished && last?.endedAt ? last.endedAt : now,
    );
};
