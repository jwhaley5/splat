import { StatusPill } from "@/components/Camera/StatusPill";

const hints: Record<string, string> = {
    initializing: "Hold steady…",
    excessiveMotion: "Move slower",
    insufficientFeatures: "Point at more detail or add light",
    relocalizing: "Tracking lost. Hold steady",
    notAvailable: "Tracking lost. Hold steady",
    // Capture quality, measured on the device while scanning (blur from turn speed and exposure, and light level).
    blurry: "Frames are blurring. Turn slower",
    tooDark: "Too dark. Turn on more lights",
};

export const TrackingHint = ({ tracking }: { tracking: string }) => {
    const hint = hints[tracking];

    return hint ? <StatusPill label={hint} tone="busy" /> : null;
};
