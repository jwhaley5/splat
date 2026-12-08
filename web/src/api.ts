import type { AuthSession } from "./auth/session";
import type { ScanDetails, ScanStatus, ScanSummary } from "./scans/types";

export class NotFoundError extends Error {
    constructor() {
        super("This scan does not exist, or it belongs to another account.");
    }
}

export class SignedOutError extends Error {
    constructor() {
        super("You have been signed out. Sign in again to continue.");
    }
}

/** Requests to the scan service as the signed-in user. A 401 ends the local session. */
export const createApi = (apiUrl: string, session: AuthSession) => {
    const get = async <T>(path: string): Promise<T> => {
        const token = await session.accessToken();
        if (!token) {
            throw new SignedOutError();
        }
        const response = await fetch(`${apiUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
        if (response.status === 401) {
            session.forget();
            throw new SignedOutError();
        }
        if (response.status === 404) {
            throw new NotFoundError();
        }
        if (!response.ok) {
            throw new Error(`The scan service returned ${response.status}.`);
        }
        return (await response.json()) as T;
    };
    return {
        listScans: async () => (await get<{ scans: ScanSummary[] }>("/scans")).scans,
        scanStatus: (id: string) => get<ScanStatus>(`/scans/${encodeURIComponent(id)}`),
        scanDetails: (id: string) => get<ScanDetails>(`/scans/${encodeURIComponent(id)}/details`),
    };
};

export type Api = ReturnType<typeof createApi>;
