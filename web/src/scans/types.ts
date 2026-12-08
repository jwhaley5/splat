export type RoomDimensions =
    | { metric: true; unit: "m"; width_m: number; depth_m: number; height_m: number; footprint_m2: number }
    | { metric: false; unit: string; extents: number[] };

/** One scan as `GET /scans` lists it (splat/api/handler.py `summary`). */
export type ScanSummary = {
    id: string;
    name: string | null;
    createdAt: string | null;
    durationSeconds: number | null;
    state: string;
    stage: string | null;
    updatedAt: string | null;
    dimensions: RoomDimensions | null;
    /** Share of the recording's frames the reconstruction could place, 0 to 1. */
    registeredRatio: number | null;
    /** A one-hour link to a small picture of the splat. */
    thumbUrl: string | null;
};

/** The parts of `GET /scans/{id}` the library shows. */
export type ScanStatus = {
    state: string;
    stage?: string;
    message?: string;
};

export type StageTiming = { stage: string; startedAt: string; endedAt?: string | null; failed?: boolean };

/** `GET /scans/{id}` as the detail page reads it; the job may add fields the page ignores. */
export type ScanStatusDetail = ScanStatus & {
    updatedAt?: string;
    uploadedAt?: string;
    jobStartedAt?: string;
    stages?: StageTiming[];
    hasPreview?: boolean;
    previewUrl?: string;
    splatUrl?: string;
};

export type TrainingPoint = { step: number; seconds?: number; gaussians?: number; loss?: number | null; val_psnr?: number | null };

/**
 * The parts of the pipeline's `summary.json` the page shows (splat/pipeline run_job.py). Every field is optional:
 * older scans were processed before some of them were recorded, and NaN arrives as null.
 */
export type PipelineSummary = Partial<{
    steps_requested: number;
    duration_seconds: number;
    candidate_frames: number;
    selected_frames: number;
    registered_frames: number;
    total_frames: number;
    registered_ratio: number;
    points_3d: number;
    mean_reprojection_error_px: number;
    focal_prior_enabled: boolean;
    focal_prior_source: string | null;
    focal_prior_px: number | null;
    focal_final_px: number;
    fov_final_deg: number;
    aligned_to_arkit: boolean;
    metric_scale: boolean;
    align_rmse_m: number | null;
    align_frames: number | null;
    align_error: string | null;
    candidate_models: number;
    pycolmap_version: string;
    colmap_gpu: boolean;
    train_steps: number;
    steps_run: number;
    stopped_early: boolean;
    gaussian_cap: number;
    capped_at_step: number | null;
    train_max_side: number;
    curve: TrainingPoint[];
    gaussians: number;
    train_views: number;
    val_views: number;
    val_psnr: number | null;
    final_loss: number | null;
    train_seconds: number;
    splat_bytes: number;
    torch_version: string;
    total_seconds: number;
}>;

export type FileKind = "video" | "poses" | "lens" | "room" | "floorplan" | "splat" | "preview";

export type ScanFile = { kind: FileKind; name: string; bytes: number; updatedAt: string; url: string };

/** `GET /scans/{id}/details` (splat/api/handler.py `details`). */
export type ScanDetails = {
    scan: ScanSummary;
    status: ScanStatusDetail;
    summary: PipelineSummary | null;
    files: ScanFile[];
};
