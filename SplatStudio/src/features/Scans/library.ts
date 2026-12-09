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

/** States only the cloud job reports. "queued" and "not_uploaded" are known better by the device that uploaded. */
const PROCESSED: RemoteState[] = ["processing", "ready", "failed"];

const toRemoteState = (state: string): RemoteState =>
    (REMOTE_STATES as string[]).includes(state)
        ? (state as RemoteState)
        : "queued";

export const parseDimensions = (
    text: string | null,
): RoomDimensions | undefined => {
    if (!text) {
        return undefined;
    }
    try {
        return JSON.parse(text) as RoomDimensions;
    } catch {
        return undefined;
    }
};

const IN_PROGRESS_UPLOAD: RemoteState[] = ["uploading", "upload_failed"];

/**
 * One list from the scans recorded on this device and the last list from the cloud. A scan in both appears once.
 * Its name is, in order: a rename not yet sent to the cloud, the cloud's name, the name on this device. Its state is
 * the cloud's once the cloud has begun processing it, except while this device is still uploading it.
 * A scan only in the cloud was recorded elsewhere: it has no recording here.
 */
export const mergeLibrary = (
    local: (Scan & { available: boolean })[],
    cloud: CloudScanRow[],
    pendingNames: Map<string, string> = new Map(),
): ScanListing[] => {
    const byId = new Map(cloud.map((row) => [row.id, row]));
    const merged: ScanListing[] = local.map((scan) => {
        // A held scan has never been sent, so nothing in the cloud list can describe it.
        const row = scan.send_state === "held" ? undefined : byId.get(scan.id);
        const name = pendingNames.get(scan.id) ?? (row?.name || scan.name);
        if (!row) {
            return { ...scan, name, cloudOnly: false, dimensions_json: null };
        }
        const remote = toRemoteState(row.state);
        const adopt =
            PROCESSED.includes(remote) &&
            !IN_PROGRESS_UPLOAD.includes(scan.remote_state);
        return {
            ...scan,
            name,
            remote_state: adopt ? remote : scan.remote_state,
            remote_stage: adopt ? row.stage : scan.remote_stage,
            cloudOnly: false,
            dimensions_json: row.dimensions,
            thumb_url: row.thumb_url ?? null,
            thumb_version: row.updated_at,
        };
    });
    const localIds = new Set(local.map((scan) => scan.id));
    for (const row of cloud) {
        if (!localIds.has(row.id)) {
            merged.push({
                ...cloudOnlyScan(row),
                name: pendingNames.get(row.id) ?? (row.name || "Scan"),
            });
        }
    }
    return merged.sort((a, b) => b.created_at.localeCompare(a.created_at));
};

export const cloudOnlyScan = (row: CloudScanRow): ScanListing => ({
    id: row.id,
    name: row.name || "Scan",
    created_at: row.created_at,
    kind: "splat",
    status: "complete",
    relative_path: "",
    duration_seconds: row.duration_seconds,
    error: null,
    send_state: "sent",
    remote_state: toRemoteState(row.state),
    remote_stage: row.stage,
    remote_message: null,
    available: false,
    cloudOnly: true,
    dimensions_json: row.dimensions,
    thumb_url: row.thumb_url ?? null,
    thumb_version: row.updated_at,
});
