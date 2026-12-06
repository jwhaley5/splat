import type {
    CloudScanRow,
    RemoteState,
    RoomDimensions,
    Scan,
    ScanListing,
} from "./types";

const REMOTE_STATES: RemoteState[] = [
    "not_uploaded",
    "uploading",
    "upload_failed",
    "queued",
    "processing",
    "ready",
    "failed",
];

const FINISHED: RemoteState[] = ["ready", "failed"];

const toRemoteState = (state: string): RemoteState =>
    (REMOTE_STATES as string[]).includes(state)
        ? (state as RemoteState)
        : "queued";

export const parseDimensions = (text: string | null): RoomDimensions | undefined => {
    if (!text) {
        return undefined;
    }
    try {
        return JSON.parse(text) as RoomDimensions;
    } catch {
        return undefined;
    }
};

/**
 * One list from the scans recorded on this device and the last list from the cloud. A scan in both appears once,
 * with the cloud's name (so a rename on another device shows up) and the cloud's result when it is further along.
 * A scan only in the cloud was recorded elsewhere: it has no recording here.
 */
export const mergeLibrary = (
    local: (Scan & { available: boolean })[],
    cloud: CloudScanRow[],
): ScanListing[] => {
    const byId = new Map(cloud.map((row) => [row.id, row]));
    const merged: ScanListing[] = local.map((scan) => {
        const row = byId.get(scan.id);
        if (!row) {
            return { ...scan, cloudOnly: false, dimensions_json: null };
        }
        const remote = toRemoteState(row.state);
        const adopt =
            FINISHED.includes(remote) && !FINISHED.includes(scan.remote_state);
        return {
            ...scan,
            name: row.name || scan.name,
            remote_state: adopt ? remote : scan.remote_state,
            remote_stage: adopt ? row.stage : scan.remote_stage,
            cloudOnly: false,
            dimensions_json: row.dimensions,
        };
    });
    const localIds = new Set(local.map((scan) => scan.id));
    for (const row of cloud) {
        if (localIds.has(row.id)) {
            continue;
        }
        merged.push(cloudOnlyScan(row));
    }
    return merged.sort((a, b) => b.created_at.localeCompare(a.created_at));
};

export const cloudOnlyScan = (row: CloudScanRow): ScanListing => ({
    id: row.id,
    name: row.name,
    created_at: row.created_at,
    status: "complete",
    relative_path: "",
    duration_seconds: row.duration_seconds,
    error: null,
    remote_state: toRemoteState(row.state),
    remote_stage: row.stage,
    remote_message: null,
    available: false,
    cloudOnly: true,
    dimensions_json: row.dimensions,
});
