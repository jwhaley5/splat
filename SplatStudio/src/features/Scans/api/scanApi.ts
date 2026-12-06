import { apiConfig } from "@/config.local";
import type { RoomDimensions } from "../types";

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
};

type UploadUrls = { videoUrl: string; posesUrl: string };

const call = async <T>(
    path: string,
    method: "GET" | "POST" = "GET",
): Promise<T> => {
    const response = await fetch(`${apiConfig.url}${path}`, {
        method,
        headers: { "x-api-key": apiConfig.key },
    });
    if (!response.ok) {
        throw new Error(`The scan service returned ${response.status}.`);
    }
    return (await response.json()) as T;
};

export const requestUploadUrls = (id: string) =>
    call<UploadUrls>(`/scans/${id}/upload`, "POST");

export const fetchRemoteStatus = (id: string) =>
    call<RemoteStatus>(`/scans/${id}`);
