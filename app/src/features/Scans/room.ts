import type { Camera } from "app-camera";
import type { ScanKind } from "./types";

/** What a saved room holds, counted from the room file. Floor area is not computed on the phone. */
export type RoomCounts = {
    walls: number;
    doors: number;
    windows: number;
    openings: number;
    objects: number;
    floors: number;
};

const COUNT_KEYS: (keyof RoomCounts)[] = [
    "walls",
    "doors",
    "windows",
    "openings",
    "objects",
    "floors",
];

/** Whether a scan's file is on this phone: a splat scan's video, or a room scan's room file. */
export const scanFileExists = (
    camera: Pick<Camera, "recordingExists" | "roomExists">,
    kind: ScanKind,
    relativePath: string,
) =>
    kind === "room"
        ? camera.roomExists(relativePath)
        : camera.recordingExists(relativePath);

/** The counts the native side reports as JSON. Undefined when the text is missing or any count is not a number. */
export const parseRoomCounts = (
    text: string | undefined,
): RoomCounts | undefined => {
    if (!text) {
        return undefined;
    }
    try {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        const counts = {} as RoomCounts;
        for (const key of COUNT_KEYS) {
            const value = parsed[key];
            if (typeof value !== "number" || !Number.isFinite(value)) {
                return undefined;
            }
            counts[key] = value;
        }
        return counts;
    } catch {
        return undefined;
    }
};

const plural = (count: number, one: string, many: string) =>
    `${count} ${count === 1 ? one : many}`;

/** "4 walls  ·  3 doors  ·  0 windows  ·  10 objects" */
export const roomCountsLine = (counts: RoomCounts) =>
    [
        plural(counts.walls, "wall", "walls"),
        plural(counts.doors, "door", "doors"),
        plural(counts.windows, "window", "windows"),
        plural(counts.objects, "object", "objects"),
    ].join("  ·  ");
