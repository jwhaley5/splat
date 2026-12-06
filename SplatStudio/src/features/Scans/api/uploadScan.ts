import type { Camera } from "app-camera";
import type { Scan } from "../types";
import { setRemote } from "./remoteStatus";
import { requestUploadUrls } from "./scanApi";

/** Uploads a finished scan. The cloud pipeline starts by itself when the video lands. */
export const uploadScan = async (camera: Camera, scan: Scan) => {
    await setRemote(scan.id, {
        state: "uploading",
        stage: "upload",
        message: "Uploading the scan.",
    });
    try {
        const urls = await requestUploadUrls(scan.id, {
            name: scan.name,
            createdAt: scan.created_at,
            durationSeconds: scan.duration_seconds,
        });
        if (camera.posesExist(scan.relative_path)) {
            await camera.uploadScanFile(
                scan.relative_path,
                true,
                urls.posesUrl,
            );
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
            message: `Upload failed: ${String(error)}`,
        });
        throw error;
    }
};
