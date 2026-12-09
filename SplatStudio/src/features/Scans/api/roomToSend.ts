import type { Camera } from "app-camera";

export type RoomOutcome = "saved" | "failed" | "none" | "timeout";

/** RoomPlan builds the room a few seconds after the recording ends (about 3 s on the first real scan). */
export const ROOM_WAIT_MS = 15_000;

/** Waits for the recording's room to settle; "timeout" when RoomPlan has not answered within `timeoutMs`. */
export const waitForRoom = async (
    camera: Pick<Camera, "waitForRoom">,
    relativePath: string,
    timeoutMs = ROOM_WAIT_MS,
): Promise<RoomOutcome> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), timeoutMs);
    });
    try {
        const outcome = await Promise.race([
            camera.waitForRoom(relativePath),
            timeout,
        ]);
        return outcome === "saved" ||
            outcome === "failed" ||
            outcome === "timeout"
            ? outcome
            : "none";
    } catch {
        return "failed";
    } finally {
        clearTimeout(timer);
    }
};

/**
 * Whether the room saved beside a recording should be uploaded. Waits for RoomPlan to settle it; a recording made
 * without the floor plan answers at once. After a timeout the file is used if it landed meanwhile.
 */
export const roomToSend = async (
    camera: Pick<Camera, "waitForRoom" | "roomExists">,
    scanId: string,
    relativePath: string,
    timeoutMs = ROOM_WAIT_MS,
    log: (message: string) => void = console.log,
): Promise<boolean> => {
    const outcome = await waitForRoom(camera, relativePath, timeoutMs);
    const send =
        outcome === "saved" ||
        (outcome === "timeout" && camera.roomExists(relativePath));
    log(
        `[upload] ${scanId} floor plan room: ${outcome}${outcome === "timeout" ? `, file ${send ? "found" : "missing"}` : ""}`,
    );
    return send;
};
