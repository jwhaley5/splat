import type { HttpMethod } from "@/auth/authFetch";
import { authedFetch } from "@/auth/authedApi";
import { toRoomDimensions } from "../library";
import type { CloudScanSummary, RoomDimensions } from "../types";

export type StageTiming = {
    stage: string;
    startedAt: string;
    endedAt: string | null;
    failed?: boolean;
};

export type RemoteStatus = {
    state: string;
    stage?: string;
    message?: string;
    splatUrl?: string;
    draftUrl?: string;
    draftStep?: number;
    uploadedAt?: string;
    jobStartedAt?: string;
    updatedAt?: string;
    dimensions?: RoomDimensions | null;
    stages?: StageTiming[];
    /** Share of the recording's frames the reconstruction could place, 0 to 1. */
    registeredRatio?: number;
    /** A one-hour link to a 1080-wide picture of the splat, when the scan has one. */
    previewUrl?: string;
};

type UploadUrls = { videoUrl: string; posesUrl: string; roomUrl: string };

export type UploadDetails = {
    name: string;
    createdAt: string;
    durationSeconds: number | null;
    /** The lens report saved beside a Camera-source recording. The service stores it for the cloud job. */
    lens?: unknown;
};

/** The scan service answered, but not with success. */
export class ApiError extends Error {
    constructor(readonly status: number) {
        super(
            status === 401 || status === 403
                ? "The scan service did not accept your sign-in. Try signing out and in again."
                : `The scan service returned ${status}.`,
        );
    }
}

const call = async <T>(
    path: string,
    method: HttpMethod = "GET",
    body?: unknown,
): Promise<T> => {
    const response = await authedFetch(path, {
        method,
        headers:
            body === undefined
                ? undefined
                : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
        throw new ApiError(response.status);
    }
    return (await response.json()) as T;
};

/** Registers the scan as the signed-in user's and returns the links to upload it with. */
export const requestUploadUrls = (id: string, details: UploadDetails) =>
    call<UploadUrls>(`/scans/${id}/upload`, "POST", details);

// The service's JSON is cast, not checked. The room size is checked here because screens read its fields directly,
// and it is cached from here, so a malformed one never reaches the store or a screen.

export const fetchRemoteStatus = async (id: string): Promise<RemoteStatus> => {
    const status = await call<RemoteStatus>(`/scans/${id}`);
    return { ...status, dimensions: toRoomDimensions(status.dimensions) ?? null };
};

/** The signed-in user's scans, including ones recorded on other devices. */
export const fetchCloudScans = async (): Promise<{ scans: CloudScanSummary[] }> => {
    const { scans } = await call<{ scans: CloudScanSummary[] }>("/scans");
    return {
        scans: scans.map((scan) => ({
            ...scan,
            dimensions: toRoomDimensions(scan.dimensions) ?? null,
        })),
    };
};

export const renameCloudScan = (id: string, name: string) =>
    call<{ id: string; name: string }>(`/scans/${id}`, "PATCH", { name });
