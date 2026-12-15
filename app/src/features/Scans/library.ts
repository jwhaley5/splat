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

const isFiniteNumber = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value);

/**
 * The room's size as the cloud job reported it. Undefined unless the value is one of the two shapes: metric rooms
 * carry four measurements in metres, other rooms carry a unit and its extents. An empty or partial object is
 * rejected rather than handed to a screen that would read `undefined` off it. Applied where the service's answer
 * enters the app, so every later reader can trust the type.
 */
export const toRoomDimensions = (value: unknown): RoomDimensions | undefined => {
    if (typeof value !== "object" || value === null) {
        return undefined;
    }
    const record = value as Record<string, unknown>;
    if (record.metric === true) {
        const { unit, width_m, depth_m, height_m, footprint_m2 } = record;
        if (
            unit !== "m" ||
            !isFiniteNumber(width_m) ||
            !isFiniteNumber(depth_m) ||
            !isFiniteNumber(height_m) ||
            !isFiniteNumber(footprint_m2)
        ) {
            return undefined;
        }
        return { metric: true, unit, width_m, depth_m, height_m, footprint_m2 };
    }
    if (record.metric === false) {
        const { unit, extents } = record;
        if (typeof unit !== "string" || !Array.isArray(extents)) {
            return undefined;
        }
        const numbers: number[] = [];
        for (const extent of extents) {
            if (!isFiniteNumber(extent)) {
                return undefined;
            }
            numbers.push(extent);
        }
        return { metric: false, unit, extents: numbers };
    }
    return undefined;
};

/** The room's size from the JSON text saved with the cloud list. Undefined when it is missing or not valid. */
export const parseDimensions = (
    text: string | null,
): RoomDimensions | undefined => {
    if (!text) {
        return undefined;
    }
    try {
        return toRoomDimensions(JSON.parse(text));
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
            return { ...scan, name, cloudOnly: false };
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
    thumb_url: row.thumb_url ?? null,
    thumb_version: row.updated_at,
});
