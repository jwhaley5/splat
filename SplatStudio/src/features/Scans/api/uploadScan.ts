import type { Camera } from "app-camera";
import type { Scan } from "../types";
import { getScanStore } from "./getScanStore";
import { setRemote } from "./remoteStatus";
import { roomToSend } from "./roomToSend";
import { renameCloudScan, requestUploadUrls } from "./scanApi";

/** The lens report saved beside the recording, if any. A missing or unreadable one only loses the focal-length hint. */
const readLens = (camera: Camera, relativePath: string): unknown => {
    try {
        const text = camera.lensInfo(relativePath);
        return text === undefined ? undefined : JSON.parse(text);
    } catch {
        return undefined;
    }
};

/** Uploads a finished scan. The cloud pipeline starts by itself when the video lands. */
export const uploadScan = async (camera: Camera, scan: Scan) => {
    await setRemote(scan.id, {
        state: "uploading",
        stage: "upload",
        message: "Uploading the scan.",
    });
    try {
        // The name may have changed since this scan was loaded, for instance right after recording.
        const store = await getScanStore();
        const latest = await store.get(scan.id);
        const pending = (await store.pendingRenames()).get(scan.id);
        const sentName = pending ?? latest?.name ?? scan.name;
        const urls = await requestUploadUrls(scan.id, {
            name: sentName,
            createdAt: scan.created_at,
            durationSeconds: scan.duration_seconds,
            lens: readLens(camera, scan.relative_path),
        });
        // A rename made while the scan was being registered found nothing to rename. Send it now.
        const after = await getScanStore();
        const renamed =
            (await after.pendingRenames()).get(scan.id) ??
            (await after.get(scan.id))?.name;
        if (renamed && renamed !== sentName) {
            await renameCloudScan(scan.id, renamed).catch(() => undefined);
        }
        if (camera.posesExist(scan.relative_path)) {
            await camera.uploadScanFile(
                scan.relative_path,
                true,
                urls.posesUrl,
            );
        }
        // Before the video, which starts the job, so the job finds the room as it does the poses. RoomPlan saves the
        // room a few seconds after the recording ends, so this waits for it.
        if (
            urls.roomUrl &&
            (await roomToSend(camera, scan.id, scan.relative_path))
        ) {
            await camera.uploadRoom(scan.relative_path, urls.roomUrl);
        }
        await camera.uploadScanFile(scan.relative_path, false, urls.videoUrl);
        await setRemote(scan.id, {
            state: "queued",
            stage: "queued",
            message: "Waiting for a GPU.",
        });
    } catch (error) {
        await setRemote(scan.id, {
            state: "upload_failed",
            stage: "upload",
            // A native error can carry the upload link, which is a private, time-limited credential.
            message: `Upload failed: ${String(error).replace(/https?:\/\/\S+/g, "[link]")}`,
        });
        throw error;
    }
};
