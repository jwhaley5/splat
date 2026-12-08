import { describe, expect, it } from "vitest";
import { displayName, formatDimensions, formatDuration, formatPlaced, scanBadge } from "./format";

describe("format", () => {
    it("hides the phone's default name but keeps real ones", () => {
        expect(displayName("Scan 12/7/2026, 7:34:52 PM")).toBe("Scan");
        expect(displayName("Scan 12/7/2026, 7:34:52 PM")).toBe("Scan");
        expect(displayName("Scan 2 of the kitchen")).toBe("Scan 2 of the kitchen");
        expect(displayName(null)).toBe("Scan");
    });

    it("formats length, frames placed and room size like the phone", () => {
        expect(formatDuration(61.5)).toBe("1:02");
        expect(formatDuration(null)).toBe("");
        expect(formatPlaced(0.992)).toBe("99% of frames placed");
        expect(formatPlaced(null)).toBe("");
        expect(formatDimensions({ metric: true, unit: "m", width_m: 4.1, depth_m: 3.6, height_m: 2.4, footprint_m2: 14.8 })).toBe(
            "4.1 × 3.6 m, 2.4 m high",
        );
        expect(formatDimensions({ metric: false, unit: "units", extents: [1, 2, 3] })).toBe("");
    });

    it("labels every state the service writes", () => {
        expect(scanBadge("ready")).toEqual({ label: "Splat ready", tone: "ready" });
        expect(scanBadge("processing").tone).toBe("busy");
        expect(scanBadge("failed").tone).toBe("danger");
        expect(scanBadge("not_uploaded").tone).toBe("muted");
        expect(scanBadge("something_new")).toEqual({ label: "something new", tone: "muted" });
    });
});
