import { apiConfig } from "@/config.local";

export type RemoteStatus = {
    state: string;
    stage?: string;
    message?: string;
    splatUrl?: string;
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
