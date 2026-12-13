import { StatusPill } from "@/components/Camera/StatusPill";

export const TrackingHint = ({ text }: { text: string }) => (
    <StatusPill label={text} tone="busy" />
);
