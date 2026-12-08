import { describe, expect, it } from "vitest";
import { buildSections, formatBytes, formatSeconds } from "./detail";
import { buildTimeline, totalSeconds } from "./timeline";
import type { ScanDetails } from "./types";

const scan: ScanDetails["scan"] = {
    id: "100-aaa",
    name: "Kitchen",
    createdAt: "2026-12-07T19:00:00Z",
    durationSeconds: 388.5,
    state: "ready",
    stage: "done",
    updatedAt: null,
    dimensions: { metric: true, unit: "m", width_m: 4.48, depth_m: 4.19, height_m: 2.77, footprint_m2: 18.8 },
    registeredRatio: 0.992,
    thumbUrl: null,
};

// Trimmed from a real ARKit scan's summary.json (1000000000000-3e112c8b).
const arkitSummary: ScanDetails["summary"] = {
    duration_seconds: 388.54,
    candidate_frames: 2331,
    selected_frames: 240,
    registered_frames: 238,
    total_frames: 240,
    registered_ratio: 0.992,
    points_3d: 94122,
    mean_reprojection_error_px: 0.8853,
    focal_prior_enabled: true,
    focal_prior_source: "arkit",
    focal_prior_px: 1008.07,
    focal_final_px: 1022.2,
    fov_final_deg: 70.32,
    aligned_to_arkit: true,
    metric_scale: true,
    align_rmse_m: 0.03,
    align_frames: 189,
    train_steps: 15000,
    steps_run: 9000,
    stopped_early: true,
    gaussian_cap: 500000,
    capped_at_step: 1000,
    gaussians: 515394,
    train_views: 208,
    val_views: 30,
    val_psnr: 23.41,
    train_seconds: 258,
};

const facts = (details: ScanDetails) =>
    Object.fromEntries(buildSections(details).flatMap((section) => section.facts.map((fact) => [fact.label, fact])));

describe("detail sections", () => {
    it("states an ARKit scan's figures plainly", () => {
        const f = facts({ scan, status: { state: "ready" }, summary: arkitSummary, files: [] });
        expect(f["Frames placed"].value).toBe("238 of 240, 99%");
        expect(f["Frames placed"].tone).toBeUndefined();
        expect(f["Reprojection error"].value).toBe("0.89 px");
        expect(f["ARKit alignment"].value).toBe("3.0 cm over 189 frames");
        expect(f["Held-out PSNR"].value).toBe("23.4 dB on 30 frames");
        expect(f["Focal length prior"].value).toBe("1,008 px from ARKit");
        expect(f["Focal length found"].value).toBe("1,022 px, 70.3° field of view");
        expect(f["Steps"].value).toBe("9,000 of 15,000, stopped early");
        expect(f["Gaussian limit"].value).toBe("500,000, reached at step 1,000");
        expect(f["Size"].value).toBe("4.48 × 4.19 m, 2.77 m high");
        expect(f["Training time"].value).toBe("4:18");
    });

    it("warns on a partial scan and says when there is no ARKit", () => {
        const f = facts({
            scan: { ...scan, registeredRatio: 0.5, dimensions: null },
            status: { state: "ready" },
            summary: { registered_ratio: 0.5, aligned_to_arkit: false, metric_scale: false, focal_prior_enabled: false },
            files: [],
        });
        expect(f["Frames placed"]).toMatchObject({ value: "50%", tone: "warning" });
        expect(f["ARKit alignment"].value).toBe("Not an ARKit scan");
        expect(f["Focal length prior"].value).toBe("Off");
        expect(f["Scale"].value).toBe("No real-world scale");
    });

    it("shows figures an older scan lacks as not recorded, never as zero", () => {
        const f = facts({ scan: { ...scan, registeredRatio: null, dimensions: null }, status: { state: "ready" }, summary: null, files: [] });
        for (const label of ["Frames placed", "Reprojection error", "ARKit alignment", "Held-out PSNR", "Gaussians", "Steps", "Size"]) {
            expect(f[label].value, label).toBeNull();
        }
        expect(f["Recording length"].value).toBe("6:29"); // from the scan's row
    });

    it("treats a NaN that arrived as null as not recorded", () => {
        const f = facts({ scan, status: { state: "ready" }, summary: { val_psnr: null, final_loss: null }, files: [] });
        expect(f["Held-out PSNR"].value).toBeNull();
        expect(f["Final training loss"].value).toBeNull();
    });
});

describe("formatting", () => {
    it("formats sizes and lengths", () => {
        expect(formatBytes(512)).toBe("512 bytes");
        expect(formatBytes(483_393_536)).toBe("483 MB");
        expect(formatBytes(3_565_158)).toBe("3.6 MB");
        expect(formatSeconds(731)).toBe("12:11");
        expect(formatSeconds(3720)).toBe("1 h 2 min");
        expect(formatSeconds(undefined)).toBeNull();
    });
});

describe("timeline", () => {
    it("adds the wait for a GPU and times each stage like the phone", () => {
        const status = {
            state: "ready",
            uploadedAt: "2026-12-08T00:50:00Z",
            stages: [
                { stage: "download", startedAt: "2026-12-08T00:55:00Z", endedAt: "2026-12-08T00:55:02Z" },
                { stage: "colmap", startedAt: "2026-12-08T00:55:02Z", endedAt: "2026-12-08T01:03:00Z" },
            ],
        };
        const rows = buildTimeline(status, Date.parse("2026-12-08T02:00:00Z"));
        expect(rows.map((row) => [row.key, row.seconds])).toEqual([
            ["queue", 300],
            ["download", 2],
            ["colmap", 478],
        ]);
        expect(totalSeconds(status, Date.parse("2026-12-08T02:00:00Z"))).toBe(780);
    });

    it("lists stages still to come while a job runs", () => {
        const rows = buildTimeline(
            { state: "processing", uploadedAt: "2026-12-08T00:50:00Z", stages: [{ stage: "download", startedAt: "2026-12-08T00:55:00Z" }] },
            Date.parse("2026-12-08T00:55:10Z"),
        );
        expect(rows.find((row) => row.key === "download")?.status).toBe("running");
        expect(rows.find((row) => row.key === "train")?.status).toBe("pending");
    });
});
