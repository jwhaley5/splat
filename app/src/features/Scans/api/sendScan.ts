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

/**
 * Asks the service to start the job for an uploaded scan. Until the process route exists, the video's upload still
 * starts the job through the S3 rule, so this does nothing. See openspec/changes/scan-review-before-upload, tasks 2.1
 * and 2.4: `POST /scans/{id}/process` submits the job, and a failed call here leaves the scan uploaded, not queued.
 */
const requestProcess = async (_id: string) => {};

/**
 * Sends a scan the owner chose to send: uploads the poses, room and video, then asks for processing. A held scan
 * moves to sending first and to sent once its files are in; a failed upload leaves it sending, so Retry uploads
 * again without the owner reviewing it a second time.
 */
export const sendScan = async (camera: Camera, scan: Scan) => {
  const held = scan.send_state === "held";
  if (held) {
    await (await getScanStore()).setSendState(scan.id, "held", "sending");
  }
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
    // Before the video, which starts the job, so the job finds the room as it does the poses. A floor-plan pass that is
    // still running is waited for first.
    if (
      urls.roomUrl &&
      (await roomToSend(camera, scan.id, scan.relative_path))
    ) {
      await camera.uploadRoom(scan.relative_path, urls.roomUrl);
    }
    await camera.uploadScanFile(scan.relative_path, false, urls.videoUrl);
    await (await getScanStore()).setSendState(scan.id, "sending", "sent");
    await requestProcess(scan.id);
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
