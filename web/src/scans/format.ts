import type { RoomDimensions } from "./types";

// Mirrors SplatStudio/src/features/Scans/format.ts so the web and the phone say the same things.

export const formatDuration = (seconds: number | null) => {
    if (seconds === null) {
        return "";
    }
    const whole = Math.max(0, Math.round(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/** "Dec 6, 12:52 AM" */
export const formatShortDate = (iso: string | null) =>
    iso
        ? new Date(iso).toLocaleString("en-US", {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
          })
        : "";

// The phone names a new scan "Scan " + its US-format date and time, e.g. "Scan 12/7/2026, 7:34:52 PM".
const DEFAULT_NAME = /^Scan \d{1,2}\/\d{1,2}\/\d{4}, \d{1,2}:\d{2}:\d{2}\s?[AP]M$/;

/** Scans keep their default name until renamed. The date already shows below the name. */
export const displayName = (name: string | null) => (!name || DEFAULT_NAME.test(name) ? "Scan" : name);

export type BadgeTone = "ready" | "busy" | "muted" | "danger";

export type Badge = { label: string; tone: BadgeTone };

export const BUSY_STATES = new Set(["uploading", "queued", "processing"]);

export const scanBadge = (state: string): Badge => {
    switch (state) {
        case "not_uploaded":
            return { label: "Not uploaded", tone: "muted" };
        case "uploading":
            return { label: "Uploading", tone: "busy" };
        case "queued":
            return { label: "Waiting for a GPU", tone: "busy" };
        case "processing":
            return { label: "Building splat", tone: "busy" };
        case "ready":
            return { label: "Splat ready", tone: "ready" };
        case "failed":
        case "upload_failed":
            return { label: "Processing failed", tone: "danger" };
        default:
            return { label: state.replace(/_/g, " "), tone: "muted" };
    }
};

export const formatDimensions = (dimensions: RoomDimensions | null) =>
    dimensions?.metric ? `${dimensions.width_m} × ${dimensions.depth_m} m, ${dimensions.height_m} m high` : "";

export const formatPlaced = (ratio: number | null) =>
    ratio === null ? "" : `${Math.round(ratio * 100)}% of frames placed`;

/** Below this share of frames placed, a splat is missing part of the space; the phone warns the same way. */
export const PARTIAL_SCAN_RATIO = 0.7;
