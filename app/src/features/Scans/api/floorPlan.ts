import type { Camera } from "app-camera";
import type { RecordingEvent } from "../types";

/** The events a floor-plan pass sends (`onFloorPlanEvent`). Each pass sends exactly one. */
export type FloorPlanEvent = {
    type: "roomSaved" | "roomSkipped" | "roomFailed";
    id: string;
    message?: string;
};

/** The relative path the native recorder saves a scan's video under. */
export const recordingPath = (id: string) => `Scans/${id}.mov`;

/**
 * Whether a finished walk is offered a floor-plan pass: only when the floor plan was on for that walk and this phone can
 * map one. The walk's own flag decides, not the toggle as it stands now.
 */
export const offersFloorPlan = (event: RecordingEvent, available: boolean) =>
    event.type === "finished" && event.floorPlanRequested === true && available;

/**
 * Hands the first pass event for `scanId` to `end`, once. Events for other scans, malformed events and any later event
 * are ignored, so a screen leaves on the pass's single outcome.
 */
export const onFloorPlanEnd = (
    scanId: string,
    end: (event: FloorPlanEvent) => void,
) => {
    let ended = false;
    return (json: string) => {
        if (ended) return;
        let event: FloorPlanEvent;
        try {
            event = JSON.parse(json) as FloorPlanEvent;
        } catch {
            return;
        }
        if (event.id !== scanId) return;
        ended = true;
        end(event);
    };
};

/** Whether this scan can be mapped now. Reads as false when the native question fails. */
export const canMapFloorPlan = (
    camera: Pick<Camera, "floorPlanAvailable" | "floorPlanCanMap">,
    relativePath: string,
) => {
    try {
        return camera.floorPlanAvailable() && camera.floorPlanCanMap(relativePath);
    } catch {
        return false;
    }
};
