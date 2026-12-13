import { useState } from "react";
import type { Camera } from "app-camera";
import type {
    CaptureKind,
    CaptureMode,
    CaptureSource,
    ScanLens,
} from "../types";

let remembered: CaptureMode = { kind: "scan", source: "arkit", lens: "wide" };

export const useCaptureMode = (camera: Camera) => {
    const [mode, setMode] = useState(remembered);
    const [lensAvailable] = useState(() => camera.wideLensAvailable());
    const [floorPlanAvailable] = useState(() => camera.floorPlanAvailable());
    // Remembered natively between launches, so read it from the camera rather than this module.
    const [floorPlan, setFloorPlanState] = useState(() => camera.floorPlanEnabled());

    const change = (next: CaptureMode) => {
        remembered = next;
        camera.setScanMode(next.kind === "scan" && next.source === "arkit");
        setMode(next);
    };

    const setLens = (lens: ScanLens) => {
        try {
            camera.setWideLens(lens === "ultraWide");
        } catch {
            return;
        }
        change({ ...mode, lens });
    };

    const setFloorPlan = (enabled: boolean) => {
        try {
            camera.setFloorPlan(enabled);
        } catch {
            return; // refused while recording; the control is hidden then anyway
        }
        setFloorPlanState(enabled);
    };

    return {
        kind: mode.kind,
        source: mode.source,
        lens: mode.lens,
        lensAvailable,
        floorPlanAvailable,
        floorPlan,
        setFloorPlan,
        setKind: (kind: CaptureKind) => change({ ...mode, kind }),
        setSource: (source: CaptureSource) => change({ ...mode, source }),
        setLens,
    };
};
