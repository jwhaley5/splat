import type {
    RemoteState,
    RoomDimensions,
    Scan,
    ScanListing,
    ScanStatus,
} from "./types";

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

const MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
];

/** "Dec 6, 12:52 AM" */
export const formatShortDate = (iso: string): string => {
    const date = new Date(iso);
    const hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const hour12 = hours % 12 === 0 ? 12 : hours % 12;
    return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${hour12}:${minutes} ${
        hours < 12 ? "AM" : "PM"
    }`;
};

/** Scans are named "Scan <date and time>" until renamed. The date already shows below the name. */
/** Scans are named "Scan <date and time>" until renamed, and room scans "Room <date and time>". The date already shows below the name. */
export const displayName = (
    scan: Pick<Scan, "name" | "created_at" | "kind">,
): string => {
    const date = new Date(scan.created_at).toLocaleString();
    if (scan.name === `Scan ${date}`) {
        return "Scan";
    }
    return scan.name === `Room ${date}` ? "Room" : scan.name;
};

export type BadgeTone = "ready" | "busy" | "muted" | "danger";

export type Badge = { label: string; tone: BadgeTone };

/** The one status a person cares about: recording problems first, then where the cloud job is. */
export const scanBadge = (
    scan: Pick<Scan, "kind" | "status" | "send_state">,
    available: boolean,
    remote: { state: RemoteState; stage?: string },
): Badge => {
    if (scan.kind === "room") {
        return available
            ? { label: "Saved on this phone", tone: "muted" }
            : { label: "Room file missing", tone: "danger" };
    }
    if (scan.status === "recording" || scan.status === "finalizing") {
        return { label: "Saving", tone: "busy" };
    }
    if (scan.status === "interrupted") {
        return { label: "Interrupted", tone: "danger" };
    }
    if (scan.status === "failed") {
        return { label: "Failed", tone: "danger" };
    }
    if (!available) {
        return { label: "Recording unavailable", tone: "danger" };
    }
    if (scan.send_state === "held") {
        return { label: "Ready to send", tone: "busy" };
    }
    switch (remote.state) {
        case "not_uploaded":
            return { label: "Not uploaded", tone: "muted" };
        case "uploading":
            return { label: "Uploading", tone: "busy" };
        case "upload_failed":
            return { label: "Upload failed", tone: "danger" };
        case "queued":
            return { label: "Waiting for a GPU", tone: "busy" };
        case "processing":
            return { label: "Building splat", tone: "busy" };
        case "ready":
            return { label: "Splat ready", tone: "ready" };
        case "failed":
            return { label: "Processing failed", tone: "danger" };
    }
};

export const formatDimensions = (dimensions: RoomDimensions | undefined) => {
    if (!dimensions?.metric) {
        return "";
    }
    return `${dimensions.width_m} × ${dimensions.depth_m} m, ${dimensions.height_m} m high`;
};

/** "3 scans  ·  2 ready to send  ·  1 splat ready". The held count is only what is waiting on this phone. */
export const listSummary = (
    scans: Pick<ScanListing, "kind" | "status" | "send_state" | "remote_state">[],
): string => {
    const held = scans.filter(
        (scan) =>
            scan.kind === "splat" &&
            scan.send_state === "held" &&
            scan.status === "complete",
    ).length;
    const ready = scans.filter((scan) => scan.remote_state === "ready").length;
    const count = `${scans.length} ${scans.length === 1 ? "scan" : "scans"}`;
    return [
        count,
        held > 0 ? `${held} ready to send` : "",
        ready > 0 ? `${ready} splat ready` : "",
    ]
        .filter(Boolean)
        .join("  ·  ");
};

/** Total bytes from the native size report, `{"video":…,"poses":…,"room":…,"lens":…}`. Unreadable counts as 0. */
export const storedBytes = (sizes: string | undefined): number => {
    if (!sizes) {
        return 0;
    }
    try {
        const parsed = JSON.parse(sizes) as Record<string, unknown>;
        return Object.values(parsed).reduce<number>(
            (total, value) =>
                typeof value === "number" && Number.isFinite(value)
                    ? total + value
                    : total,
            0,
        );
    } catch {
        return 0;
    }
};

/** "412 MB" or "1.3 GB", in decimal units as phone storage is labelled. */
export const formatBytes = (bytes: number): string => {
    if (bytes >= 1e9) {
        return `${(bytes / 1e9).toFixed(1)} GB`;
    }
    if (bytes >= 1e6) {
        return `${Math.round(bytes / 1e6)} MB`;
    }
    return `${Math.round(bytes / 1e3)} KB`;
};

/** Cache key for a downloaded splat: the scan id, then a version so a rebuilt splat is fetched again. */
export const splatCacheKey = (id: string, version: string | undefined) =>
    `${id}_${(version ?? "").replace(/\D/g, "") || `v${Date.now()}`}`;

/** Below this share of frames placed, a splat is missing part of the space; the review screen says so. */
export const PARTIAL_SCAN_RATIO = 0.7;

/** A plain-language warning for a scan the reconstruction could only partly place, or undefined when it is fine. */
export const partialScanWarning = (
    ratio: number | undefined,
): string | undefined =>
    ratio === undefined || ratio >= PARTIAL_SCAN_RATIO
        ? undefined
        : `Only ${Math.round(ratio * 100)}% of this scan could be placed, so part of the space is missing or soft. ` +
          "This usually means the frames were dark or blurred: next time turn on more lights and move slower.";
