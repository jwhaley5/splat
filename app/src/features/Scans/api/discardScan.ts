import type { Camera } from "app-camera";
import type { Scan } from "../types";
import type { ScanStore } from "./ScanStore";
import { notifyLibraryChanged } from "./libraryEvents";

/**
 * Deletes a scan that was never sent: its recording and the files saved beside it, then its record on this phone.
 * The files go first, so a failure leaves the scan listed to try again. Nothing is deleted in the cloud, because a
 * held scan has never been there.
 */
export const discardScan = async (
  camera: Pick<Camera, "deleteRecording">,
  store: ScanStore,
  scan: Pick<Scan, "id" | "relative_path" | "send_state">,
) => {
  if (scan.send_state !== "held") {
    throw new Error("Only a scan that was never sent can be discarded");
  }
  camera.deleteRecording(scan.relative_path);
  await store.discardHeld(scan.id);
  notifyLibraryChanged();
};
