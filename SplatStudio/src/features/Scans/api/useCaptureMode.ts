import { useState } from "react";
import type { Camera } from "app-camera";
import type { CaptureKind, CaptureMode, CaptureSource } from "../types";

let remembered: CaptureMode = { kind: "scan", source: "arkit" };

export const useCaptureMode = (camera: Camera) => {
    const [mode, setMode] = useState(remembered);

    const change = (next: CaptureMode) => {
        remembered = next;
        camera.setScanMode(next.kind === "scan" && next.source === "arkit");
        setMode(next);
    };

    return {
        kind: mode.kind,
        source: mode.source,
        setKind: (kind: CaptureKind) => change({ ...mode, kind }),
        setSource: (source: CaptureSource) => change({ ...mode, source }),
    };
};
