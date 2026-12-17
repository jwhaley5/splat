import { postPath } from "../writing/posts";
import { POST_SLUG } from "../writing/slugs";
import { formatDimensions, formatDuration, PARTIAL_SCAN_RATIO } from "./format";
import type { FileKind, PipelineSummary, ScanDetails } from "./types";

/** One figure on the detail page. `value` is null when the pipeline did not record it for this scan. */
export type Fact = { label: string; value: string | null; note?: string; tone?: "warning"; learnMore?: { label: string; href: string } };

export type Section = { title: string; facts: Fact[] };

const whole = (n: number) => Math.round(n).toLocaleString("en-US");

const has = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);

/** "1:02" for under an hour, "1 h 2 min" beyond. */
export const formatSeconds = (seconds: number | null | undefined) => {
    if (!has(seconds)) {
        return null;
    }
    return seconds >= 3600 ? `${Math.floor(seconds / 3600)} h ${Math.round((seconds % 3600) / 60)} min` : formatDuration(seconds);
};

export const formatBytes = (bytes: number) => {
    const units = ["bytes", "KB", "MB", "GB"];
    let value = bytes;
    let unit = 0;
    while (value >= 1000 && unit < units.length - 1) {
        value /= 1000;
        unit += 1;
    }
    return unit === 0 ? `${bytes} bytes` : `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
};

export const FILE_LABELS: Record<FileKind, { title: string; note: string }> = {
    video: { title: "Original recording", note: "The video as the phone uploaded it." },
    poses: { title: "ARKit camera path", note: "One line per frame: ARKit's camera position, direction and lens. ARKit scans only." },
    lens: { title: "Lens report", note: "The camera's field of view as the phone reported it. Camera scans only." },
    room: { title: "RoomPlan room", note: "Walls, doors, windows and furniture as Apple's RoomPlan measured them with LiDAR, in ARKit's coordinates. Floor plan scans only." },
    floorplan: { title: "Floor plan", note: "The room from above with wall lengths, doors and furniture, in the splat's coordinates, as an SVG drawing." },
    splat: { title: "Splat", note: "The Gaussian splat as a PLY file, for any splat viewer or editor." },
    preview: { title: "Preview picture", note: "A rendered view of the splat." },
};

const placedFact = (summary: PipelineSummary, ratio: number | null): Fact => {
    const share = has(summary.registered_ratio) ? summary.registered_ratio : ratio;
    if (!has(share)) {
        return { label: "Frames placed", value: null };
    }
    const counts = has(summary.registered_frames) && has(summary.total_frames) ? `${summary.registered_frames} of ${summary.total_frames}, ` : "";
    const partial = share < PARTIAL_SCAN_RATIO;
    return {
        label: "Frames placed",
        value: `${counts}${Math.round(share * 100)}%`,
        note: partial
            ? "Below 70%: part of the space is missing or soft in the splat."
            : "Share of the chosen frames COLMAP could give a camera position. Frames it could not place add nothing to the splat.",
        tone: partial ? "warning" : undefined,
    };
};

const alignmentFact = (summary: PipelineSummary): Fact => {
    if (summary.aligned_to_arkit === false && !has(summary.align_rmse_m)) {
        return {
            label: "ARKit alignment",
            value: summary.align_error ?? "Not an ARKit scan",
            note: "Without ARKit the splat has no real-world scale, so the room size is not in metres.",
        };
    }
    if (!has(summary.align_rmse_m)) {
        return { label: "ARKit alignment", value: null };
    }
    const frames = has(summary.align_frames) ? ` over ${summary.align_frames} frames` : "";
    return {
        label: "ARKit alignment",
        value: `${(summary.align_rmse_m * 100).toFixed(1)} cm${frames}`,
        note: "Typical distance between COLMAP's camera path, once scaled, and ARKit's. The splat takes its real-world scale and its up direction from this fit.",
        learnMore: { label: "How this works", href: postPath(POST_SLUG.umeyama) },
    };
};

const focalPriorValue = (summary: PipelineSummary) => {
    if (summary.focal_prior_enabled === false) {
        return "Off";
    }
    if (has(summary.focal_prior_px)) {
        const source = summary.focal_prior_source === "arkit" ? "ARKit" : summary.focal_prior_source === "lens" ? "the lens report" : summary.focal_prior_source;
        return `${whole(summary.focal_prior_px)} px${source ? ` from ${source}` : ""}`;
    }
    return summary.focal_prior_enabled ? "None available, COLMAP's guess" : null;
};

/** Everything the pipeline recorded, grouped the way the page shows it. */
export const buildSections = (details: ScanDetails): Section[] => {
    const summary = details.summary ?? {};
    const scan = details.scan;
    const curveSeconds = summary.curve?.length ? summary.curve[summary.curve.length - 1].seconds : undefined;

    return [
        {
            title: "Quality",
            facts: [
                placedFact(summary, scan.registeredRatio),
                {
                    label: "Reprojection error",
                    value: has(summary.mean_reprojection_error_px) ? `${summary.mean_reprojection_error_px.toFixed(2)} px` : null,
                    note: "Average distance between where COLMAP's 3D points land in each frame and where they were seen. Lower is better; around 1 px or less is a clean solve.",
                },
                alignmentFact(summary),
                {
                    label: "Held-out PSNR",
                    value: has(summary.val_psnr) ? `${summary.val_psnr.toFixed(1)} dB${has(summary.val_views) ? ` on ${summary.val_views} frames` : ""}` : null,
                    note: "How closely the splat reproduces frames it never trained on. Higher is better; compare scans by this, not by training loss.",
                },
                { label: "Gaussians", value: has(summary.gaussians) ? whole(summary.gaussians) : null },
                { label: "3D points from COLMAP", value: has(summary.points_3d) ? whole(summary.points_3d) : null, note: "The sparse point cloud training starts from." },
            ],
        },
        {
            title: "Camera",
            facts: [
                {
                    label: "Focal length prior",
                    value: focalPriorValue(summary),
                    note: "Where COLMAP started its focal length. Without one it guesses 1.2 × the image's long side, which only suits the 1x lens.",
                },
                {
                    label: "Focal length found",
                    value: has(summary.focal_final_px)
                        ? `${whole(summary.focal_final_px)} px${has(summary.fov_final_deg) ? `, ${summary.fov_final_deg.toFixed(1)}° field of view` : ""}`
                        : null,
                },
            ],
        },
        {
            title: "Room",
            facts: [
                {
                    label: "Size",
                    value: formatDimensions(scan.dimensions) || null,
                    note: scan.dimensions?.metric ? `Floor area ${scan.dimensions.footprint_m2} m².` : undefined,
                },
                {
                    label: "Scale",
                    value: summary.metric_scale === undefined ? null : summary.metric_scale ? "Real-world metres" : "No real-world scale",
                },
            ],
        },
        {
            title: "Frames",
            facts: [
                { label: "Recording length", value: formatSeconds(summary.duration_seconds ?? scan.durationSeconds) },
                { label: "Frames considered", value: has(summary.candidate_frames) ? whole(summary.candidate_frames) : null },
                { label: "Sharp frames chosen", value: has(summary.selected_frames) ? whole(summary.selected_frames) : null },
                {
                    label: "Training and held-out frames",
                    value: has(summary.train_views) && has(summary.val_views) ? `${summary.train_views} and ${summary.val_views}` : null,
                },
            ],
        },
        {
            title: "Training",
            facts: [
                {
                    label: "Steps",
                    value: has(summary.steps_run)
                        ? `${whole(summary.steps_run)} of ${whole(summary.train_steps ?? summary.steps_requested ?? summary.steps_run)}${summary.stopped_early ? ", stopped early" : ""}`
                        : has(summary.train_steps)
                          ? whole(summary.train_steps)
                          : null,
                    note: summary.stopped_early ? "Training ended once held-out PSNR gained less than 0.1 dB over two checks (never before 40% of the steps)." : undefined,
                },
                {
                    label: "Gaussian limit",
                    value: has(summary.gaussian_cap)
                        ? `${whole(summary.gaussian_cap)}${has(summary.capped_at_step) ? `, reached at step ${whole(summary.capped_at_step)}` : ", not reached"}`
                        : null,
                },
                { label: "Training image size", value: has(summary.train_max_side) ? `${summary.train_max_side} px long side` : null },
                { label: "Final training loss", value: has(summary.final_loss) ? summary.final_loss.toFixed(4) : null },
                { label: "Training time", value: formatSeconds(summary.train_seconds ?? curveSeconds) },
            ],
        },
        {
            title: "Software",
            facts: [
                { label: "COLMAP", value: summary.pycolmap_version ? `pycolmap ${summary.pycolmap_version}${summary.colmap_gpu ? " on the GPU" : ""}` : null },
                { label: "PyTorch", value: summary.torch_version ?? null },
                { label: "Whole job", value: formatSeconds(summary.total_seconds) },
            ],
        },
    ];
};
