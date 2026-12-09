import type { Camera } from "app-camera";

/** How a recording's floor-plan pass ended: "saved", "skipped", "failed", or "none" when no pass ran for it. */
export type RoomOutcome = "saved" | "skipped" | "failed" | "none";

/**
 * Resolves once the recording's floor-plan pass, if one is running, has ended. It never times out: native answers at once
 * when no pass is running, and a running pass ends when the owner saves, skips or cancels it.
 */
export const waitForRoom = async (
    camera: Pick<Camera, "waitForRoom">,
    relativePath: string,
): Promise<RoomOutcome> => {
    try {
        const outcome = await camera.waitForRoom(relativePath);
        return outcome === "saved" ||
            outcome === "skipped" ||
            outcome === "failed"
            ? outcome
            : "none";
    } catch {
        return "failed";
    }
};

/** Whether the room saved beside a recording should be uploaded: only when its pass saved it and the file is there. */
export const roomToSend = async (
    camera: Pick<Camera, "waitForRoom" | "roomExists">,
    scanId: string,
    relativePath: string,
    log: (message: string) => void = console.log,
): Promise<boolean> => {
    const outcome = await waitForRoom(camera, relativePath);
    const send = outcome === "saved" && camera.roomExists(relativePath);
    log(`[upload] ${scanId} floor plan room: ${outcome}`);
    return send;
};
