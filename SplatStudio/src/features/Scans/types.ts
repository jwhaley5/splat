import type { QueryResultRow } from "nitro-sqlite";

export type ScanStatus =
    "recording" | "finalizing" | "complete" | "interrupted" | "failed";

export type RemoteState =
    | "not_uploaded"
    | "uploading"
    | "upload_failed"
    | "queued"
    | "processing"
    | "ready"
    | "failed";

export type Scan = QueryResultRow & {
    id: string;
    name: string;
    created_at: string;
    status: ScanStatus;
    relative_path: string;
    duration_seconds: number | null;
    error: string | null;
    remote_state: RemoteState;
    remote_stage: string | null;
    remote_message: string | null;
};

export type RoomDimensions =
    | {
          metric: true;
          unit: "m";
          width_m: number;
          depth_m: number;
          height_m: number;
          footprint_m2: number;
      }
    | { metric: false; unit: string; extents: number[] };

/** One scan as the service lists it. */
export type CloudScanSummary = {
    id: string;
    name: string | null;
    createdAt: string | null;
    durationSeconds: number | null;
    state: string;
    stage: string | null;
    updatedAt: string | null;
    dimensions: RoomDimensions | null;
    /** A one-hour link to a small picture of the splat, when the scan has one. */
    thumbUrl?: string | null;
};

/** The saved copy of the last list fetched from the service. */
export type CloudScanRow = QueryResultRow & {
    id: string;
    name: string;
    created_at: string;
    duration_seconds: number | null;
    state: string;
    stage: string | null;
    updated_at: string | null;
    dimensions: string | null;
    fetched_at: string;
    thumb_url: string | null;
};

export type ScanListing = Scan & {
    available: boolean;
    /** Recorded on another device: no recording here, only what is in the cloud. */
    cloudOnly: boolean;
    /** The cloud's room size as JSON text, or null. Read it with `parseDimensions`. */
    dimensions_json: string | null;
    /** A picture of the splat from the last cloud list, and the cloud version it belongs to (for caching). */
    thumb_url?: string | null;
    thumb_version?: string | null;
};

export type ScanDetails = {
    scan: Scan;
    available: boolean;
    cloudOnly: boolean;
    dimensions_json: string | null;
};

export type CaptureKind = "photo" | "scan";

export type CaptureSource = "arkit" | "camera";

export type ScanLens = "wide" | "ultraWide";

export type CaptureMode = {
    kind: CaptureKind;
    source: CaptureSource;
    lens: ScanLens;
};

export type RecordingEvent = {
    type: "started" | "finished" | "failed" | "interrupted";
    id: string;
    duration?: number;
    message?: string;
};
