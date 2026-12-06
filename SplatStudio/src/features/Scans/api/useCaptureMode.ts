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

    return {
        kind: mode.kind,
        source: mode.source,
        lens: mode.lens,
        lensAvailable,
        setKind: (kind: CaptureKind) => change({ ...mode, kind }),
        setSource: (source: CaptureSource) => change({ ...mode, source }),
        setLens,
    };
};
