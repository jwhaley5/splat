import { StatusPill } from "@/components/Camera/StatusPill";

const hints: Record<string, string> = {
    initializing: "Hold steady…",
    excessiveMotion: "Move slower",
    insufficientFeatures: "Point at more detail or add light",
    relocalizing: "Tracking lost. Hold steady",
    notAvailable: "Tracking lost. Hold steady",
};

export const TrackingHint = ({ tracking }: { tracking: string }) => {
    const hint = hints[tracking];

    return hint ? <StatusPill label={hint} tone="busy" /> : null;
};
