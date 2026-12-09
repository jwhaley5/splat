import { useRef, useState } from "react";
import type { Camera } from "app-camera";
import { useRootNavigation } from "@/navigation/types";
import { getScanStore } from "./getScanStore";
import { notifyLibraryChanged } from "./libraryEvents";
import { onFloorPlanEnd, type FloorPlanEvent } from "./floorPlan";

export type RoomScanPhase = "idle" | "mapping" | "saving" | "failed";

const newScanId = () =>
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * A room-only scan: no walk, just the room RoomPlan maps in a guided pass. Saved as a held scan of kind "room" once the
 * pass saves its room, and then the owner goes to Review. A skipped pass leaves nothing behind.
 */
export const useRoomScan = (camera: Camera) => {
    const navigation = useRootNavigation();
    const [phase, setPhase] = useState<RoomScanPhase>("idle");
    const [failure, setFailure] = useState("");
    const phaseRef = useRef<RoomScanPhase>("idle");

    const changePhase = (next: RoomScanPhase) => {
        phaseRef.current = next;
        setPhase(next);
    };

    const fail = (message: string) => {
        changePhase("failed");
        setFailure(message);
    };

    const ended = (id: string, event: FloorPlanEvent) => {
        if (event.type === "roomSkipped") {
            changePhase("idle");
            return;
        }
        if (event.type === "roomFailed") {
            fail(event.message ?? "The room could not be saved.");
            return;
        }
        changePhase("saving");
        getScanStore()
            .then((store) =>
                store.createRoom(
                    id,
                    `Room ${new Date().toLocaleString()}`,
                    new Date().toISOString(),
                ),
            )
            .then(() => {
                notifyLibraryChanged();
                changePhase("idle");
                navigation.navigate("Review", { id });
            })
            .catch((error) =>
                fail(`Could not save the room scan: ${String(error)}`),
            );
    };

    const start = () => {
        if (phaseRef.current !== "idle" && phaseRef.current !== "failed") {
            return;
        }
        const id = newScanId();
        setFailure("");
        changePhase("mapping");
        camera.onFloorPlanEvent = onFloorPlanEnd(id, (event) =>
            ended(id, event),
        );
        try {
            camera.startRoomScan(id);
        } catch (error) {
            camera.onFloorPlanEvent = undefined;
            fail(`Could not start the room scan: ${String(error)}`);
        }
    };

    return { phase, failure, start };
};
