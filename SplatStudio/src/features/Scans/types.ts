import type { QueryResultRow } from "nitro-sqlite";

export type ScanStatus =
    "recording" | "finalizing" | "complete" | "interrupted" | "failed";

export type Scan = QueryResultRow & {
    id: string;
    name: string;
    created_at: string;
    status: ScanStatus;
    relative_path: string;
    duration_seconds: number | null;
    error: string | null;
};

export type ScanListing = Scan & { available: boolean };

export type ScanDetails = { scan: Scan; available: boolean };

export type CaptureKind = "photo" | "scan";

export type CaptureSource = "arkit" | "camera";

export type CaptureMode = { kind: CaptureKind; source: CaptureSource };

export type RecordingEvent = {
    type: "started" | "finished" | "failed" | "interrupted";
    id: string;
    duration?: number;
    message?: string;
};
