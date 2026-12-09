import type { Connection } from "nitro-sqlite";
import type {
    CloudScanRow,
    CloudScanSummary,
    RecordingEvent,
    RemoteState,
    Scan,
    ScanKind,
    ScanListing,
    ScanStatus,
    SendState,
} from "../types";
import { mergeLibrary } from "../library";

const transitions: Record<ScanStatus, ScanStatus[]> = {
    recording: ["finalizing", "failed", "interrupted"],
    finalizing: ["complete", "failed", "interrupted"],
    complete: [],
    interrupted: [],
    failed: [],
};

export class ScanStore {
    constructor(private readonly db: Connection) {}

    async create(id: string, name: string, createdAt: string): Promise<Scan> {
        if (!/^[a-zA-Z0-9-]+$/.test(id)) {
            throw new Error("Invalid scan identifier");
        }
        const cleanName = name.trim();
        if (!cleanName) {
            throw new Error("Scan name cannot be empty");
        }
        const path = `Scans/${id}.mov`;
        await this.db.executeAsync(
            "INSERT INTO scans (id, name, created_at, status, relative_path, send_state) VALUES (?, ?, ?, ?, ?, 'held')",
            [id, cleanName, createdAt, "recording", path],
        );
        return {
            id,
            name: cleanName,
            created_at: createdAt,
            kind: "splat",
            status: "recording",
            relative_path: path,
            duration_seconds: null,
            error: null,
            send_state: "held",
            remote_state: "not_uploaded",
            remote_stage: null,
            remote_message: null,
        };
    }

    /**
     * Records a room-only scan once its room is saved: it is complete at once, with no walk, and held on this phone.
     * Its room file is `Scans/<id>.room.json`, found from the path `relative_path` keeps for every scan.
     */
    async createRoom(id: string, name: string, createdAt: string): Promise<Scan> {
        if (!/^[a-zA-Z0-9-]+$/.test(id)) {
            throw new Error("Invalid scan identifier");
        }
        const cleanName = name.trim();
        if (!cleanName) {
            throw new Error("Scan name cannot be empty");
        }
        const path = `Scans/${id}.mov`;
        await this.db.executeAsync(
            "INSERT INTO scans (id, name, created_at, status, relative_path, send_state, kind) VALUES (?, ?, ?, 'complete', ?, 'held', 'room')",
            [id, cleanName, createdAt, path],
        );
        return {
            id,
            name: cleanName,
            created_at: createdAt,
            kind: "room",
            status: "complete",
            relative_path: path,
            duration_seconds: null,
            error: null,
            send_state: "held",
            remote_state: "not_uploaded",
            remote_stage: null,
            remote_message: null,
        };
    }

    async rename(id: string, name: string): Promise<void> {
        const cleanName = name.trim();
        if (!cleanName) {
            throw new Error("Scan name cannot be empty");
        }
        const result = await this.db.executeAsync(
            "UPDATE scans SET name = ? WHERE id = ?",
            [cleanName, id],
        );
        if (result.rowsAffected !== 1) {
            throw new Error("Scan not found");
        }
    }

    async transition(
        id: string,
        from: ScanStatus,
        to: ScanStatus,
        duration: number | null = null,
        error: string | null = null,
    ): Promise<void> {
        if (!transitions[from].includes(to)) {
            throw new Error(`Invalid scan transition: ${from} to ${to}`);
        }
        if (
            to === "complete" &&
            (duration === null || !Number.isFinite(duration) || duration <= 0)
        ) {
            throw new Error("Completed scan needs a duration");
        }
        const result = await this.db.executeAsync(
            "UPDATE scans SET status = ?, duration_seconds = ?, error = ?, send_state = CASE WHEN ? = 'complete' THEN 'held' ELSE send_state END WHERE id = ? AND status = ?",
            [to, duration, error, to, id, from],
        );
        if (result.rowsAffected !== 1) {
            throw new Error("Scan state changed or scan was not found");
        }
    }

    /**
     * Moves a scan's send state, only from the state it is expected to be in. A finished recording is held, so
     * Send moves it to sending and a finished upload moves it to sent.
     */
    async setSendState(
        id: string,
        from: SendState,
        to: SendState,
    ): Promise<void> {
        const result = await this.db.executeAsync(
            "UPDATE scans SET send_state = ? WHERE id = ? AND send_state = ?",
            [to, id, from],
        );
        if (result.rowsAffected !== 1) {
            throw new Error("Scan send state changed or scan was not found");
        }
    }

    /** Forgets a scan that was never sent: its local record and any pending rename. The recording file is the caller's. */
    async discardHeld(id: string): Promise<void> {
        await this.db.transaction(async (tx) => {
            const result = await tx.executeAsync(
                "DELETE FROM scans WHERE id = ? AND send_state = 'held'",
                [id],
            );
            if (result.rowsAffected !== 1) {
                throw new Error("Only a scan that was never sent can be discarded");
            }
            await tx.executeAsync("DELETE FROM pending_renames WHERE id = ?", [id]);
        });
    }

    /** Persists the outcome the native recorder reported for a scan. */
    async applyRecordingEvent(event: RecordingEvent): Promise<void> {
        if (event.type === "started") {
            return;
        }
        const scan = await this.get(event.id);
        if (!scan) {
            throw new Error("Scan not found");
        }
        if (event.type === "finished") {
            if (scan.status === "recording") {
                await this.transition(event.id, "recording", "finalizing");
            }
            await this.transition(
                event.id,
                "finalizing",
                "complete",
                event.duration ?? null,
            );
            return;
        }
        await this.transition(
            event.id,
            scan.status,
            event.type,
            null,
            event.message ?? "Recording failed.",
        );
    }

    async markFailed(id: string, error: unknown): Promise<void> {
        await this.transition(id, "recording", "failed", null, String(error));
    }

    async setRemote(
        id: string,
        state: RemoteState,
        stage: string | null = null,
        message: string | null = null,
    ): Promise<void> {
        const result = await this.db.executeAsync(
            "UPDATE scans SET remote_state = ?, remote_stage = ?, remote_message = ? WHERE id = ?",
            [state, stage, message, id],
        );
        if (result.rowsAffected !== 1) {
            throw new Error("Scan not found");
        }
    }

    async get(id: string): Promise<Scan | undefined> {
        const result = await this.db.executeAsync<Scan>(
            "SELECT * FROM scans WHERE id = ?",
            [id],
        );
        return result.rows._array[0];
    }

    async list(): Promise<Scan[]> {
        const result = await this.db.executeAsync<Scan>(
            "SELECT * FROM scans ORDER BY created_at DESC, id DESC",
        );
        return result.rows._array;
    }

    /** Replaces the saved cloud list with a fresh one. */
    async replaceCloud(
        scans: CloudScanSummary[],
        fetchedAt: string,
    ): Promise<void> {
        await this.db.transaction(async (tx) => {
            await tx.executeAsync("DELETE FROM cloud_scans");
            for (const scan of scans) {
                await tx.executeAsync(
                    "INSERT INTO cloud_scans (id, name, created_at, duration_seconds, state, stage, updated_at, dimensions, fetched_at, thumb_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    [
                        scan.id,
                        scan.name?.trim() ?? "",
                        scan.createdAt ?? fetchedAt,
                        scan.durationSeconds,
                        scan.state,
                        scan.stage,
                        scan.updatedAt,
                        scan.dimensions ? JSON.stringify(scan.dimensions) : null,
                        fetchedAt,
                        scan.thumbUrl ?? null,
                    ],
                );
            }
        });
    }

    async listCloud(): Promise<CloudScanRow[]> {
        const result = await this.db.executeAsync<CloudScanRow>(
            "SELECT * FROM cloud_scans ORDER BY created_at DESC, id DESC",
        );
        return result.rows._array;
    }

    async getCloud(id: string): Promise<CloudScanRow | undefined> {
        const result = await this.db.executeAsync<CloudScanRow>(
            "SELECT * FROM cloud_scans WHERE id = ?",
            [id],
        );
        return result.rows._array[0];
    }

    /** Renames the saved cloud copy, if there is one. The recording on this device is renamed separately. */
    async renameCloud(id: string, name: string): Promise<void> {
        await this.db.executeAsync(
            "UPDATE cloud_scans SET name = ? WHERE id = ?",
            [name.trim(), id],
        );
    }

    async reconcile(): Promise<void> {
        await this.db.executeAsync(
            "UPDATE scans SET status = 'interrupted', error = 'Recording did not finish before the app closed.' WHERE status IN ('recording', 'finalizing')",
        );
        await this.db.executeAsync(
            "UPDATE scans SET remote_state = 'upload_failed', remote_stage = 'upload', remote_message = 'The upload did not finish before the app closed. Try again.' WHERE remote_state = 'uploading'",
        );
    }

    async listLibrary(
        fileExists: (path: string, kind: ScanKind) => boolean,
    ): Promise<ScanListing[]> {
        return mergeLibrary(
            await this.listWithAvailability(fileExists),
            await this.listCloud(),
            await this.pendingRenames(),
        );
    }

    /** Names the user typed that the service has not accepted yet, by scan id. */
    async pendingRenames(): Promise<Map<string, string>> {
        const result = await this.db.executeAsync<{ id: string; name: string }>(
            "SELECT id, name FROM pending_renames",
        );
        return new Map(result.rows._array.map((row) => [row.id, row.name]));
    }

    async setPendingRename(id: string, name: string): Promise<void> {
        await this.db.executeAsync(
            "INSERT INTO pending_renames (id, name, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at",
            [id, name.trim(), new Date().toISOString()],
        );
    }

    /** Clears a pending rename, but only if the name is still the one that was sent. A newer rename stays pending. */
    async clearPendingRename(id: string, sentName: string): Promise<void> {
        await this.db.executeAsync(
            "DELETE FROM pending_renames WHERE id = ? AND name = ?",
            [id, sentName.trim()],
        );
    }

    async getSetting(key: string): Promise<string | undefined> {
        const result = await this.db.executeAsync<{ value: string }>(
            "SELECT value FROM settings WHERE key = ?",
            [key],
        );
        return result.rows._array[0]?.value;
    }

    async setSetting(key: string, value: string): Promise<void> {
        await this.db.executeAsync(
            "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [key, value],
        );
    }

    /**
     * Forgets everything that came from one account's cloud library, for when a different account signs in.
     * Recordings stay on the device but no longer claim to be uploaded: that upload belongs to the other account, so a
     * finished scan that was sent goes back to held for the new account. A scan mid-send keeps its send state.
     */
    async forgetCloudAccount(): Promise<void> {
        await this.db.transaction(async (tx) => {
            await tx.executeAsync("DELETE FROM cloud_scans");
            await tx.executeAsync("DELETE FROM pending_renames");
            await tx.executeAsync(
                "UPDATE scans SET remote_state = 'not_uploaded', remote_stage = NULL, remote_message = NULL, send_state = CASE WHEN status = 'complete' AND send_state = 'sent' THEN 'held' ELSE send_state END WHERE remote_state <> 'not_uploaded'",
            );
        });
    }

    async listWithAvailability(
        fileExists: (path: string, kind: ScanKind) => boolean,
    ): Promise<(Scan & { available: boolean })[]> {
        const scans = await this.list();
        return scans.map((scan) => ({
            ...scan,
            available:
                scan.status === "complete" &&
                fileExists(scan.relative_path, scan.kind),
        }));
    }
}
