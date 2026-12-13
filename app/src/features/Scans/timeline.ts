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

/**
 * Spot prices per hour for the GPU instances the processing queue may use (g6.xlarge, g6.2xlarge, g5.xlarge,
 * g5.2xlarge in us-east-1), read from EC2's Spot price history on 2026-12-07. The queue takes whichever is cheapest
 * and available, so an estimate is a range. Update these when the prices or the instance types change.
 */
export const GPU_PRICE_PER_HOUR = { low: 0.66, high: 1.06 } as const;

/** Instance time the job's own stages do not show: booting and pulling the image before, idling before shutdown. */
export const GPU_OVERHEAD_SECONDS = 240;

export type CostEstimate = {
    low: number;
    high: number;
    billedSeconds: number;
    finished: boolean;
};

/**
 * Roughly what the GPU instance cost for this scan: the job's running time plus the overhead, at the Spot price
 * range. Waiting for capacity before the instance starts is not billed. Null until the job has started.
 */
export const estimateGpuCost = (
    view: RemoteView,
    now: number,
): CostEstimate | null => {
    const stages = view.stages ?? [];
    const first = stages[0]?.startedAt;
    if (!first) {
        return null;
    }
    const finished = view.state === "ready" || view.state === "failed";
    const last = stages[stages.length - 1];
    const end = finished && last?.endedAt ? last.endedAt : now;
    const billedSeconds = seconds(first, end) + GPU_OVERHEAD_SECONDS;
    const hours = billedSeconds / 3600;
    return {
        low: hours * GPU_PRICE_PER_HOUR.low,
        high: hours * GPU_PRICE_PER_HOUR.high,
        billedSeconds,
        finished,
    };
};

/** "About $0.47 ($0.36 to $0.58)", or "so far" while the job is still running. */
export const formatCost = (cost: CostEstimate): string => {
    const money = (value: number) => `$${value.toFixed(2)}`;
    const middle = money((cost.low + cost.high) / 2);
    return `${cost.finished ? "Estimated GPU cost" : "GPU cost so far"}: about ${middle} (${money(cost.low)} to ${money(cost.high)})`;
};
