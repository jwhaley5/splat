// The words and the choice behind the one hint line on the scan camera. Kept free of native imports so the rules can be
// tested without the renderer.

export const TRACKING_HINTS: Record<string, string> = {
    initializing: "Hold steady…",
    excessiveMotion: "Move slower",
    insufficientFeatures: "Point at more detail or add light",
    relocalizing: "Tracking lost. Hold steady",
    notAvailable: "Tracking lost. Hold steady",
    // Capture quality, measured on the device while scanning (blur from turn speed and exposure, and light level).
    blurry: "Frames are blurring. Turn slower",
    tooDark: "Too dark. Turn on more lights",
};

export const trackingHint = (tracking: string): string | undefined =>
    TRACKING_HINTS[tracking];

export type NoticeInput = {
    problem: boolean;
    photoStatus: boolean;
    trackingText: string | undefined;
    sideways: boolean;
};

/** The one message under the top controls, in priority order: a problem, then the photo status, then tracking, then the tip. */
export const chooseNotice = ({
    problem,
    photoStatus,
    trackingText,
    sideways,
}: NoticeInput): "problem" | "photoStatus" | "tracking" | "sideways" | null => {
    if (problem) return "problem";
    if (photoStatus) return "photoStatus";
    if (trackingText) return "tracking";
    if (sideways) return "sideways";
    return null;
};
