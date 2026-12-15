/** What the app needs from the native sign-in module. Kept narrow so the request logic can be tested. */
export type AuthPort = {
    accessToken(): Promise<string | undefined>;
};

/** The request methods `fetch` takes. A closed union, so the runtime's `fetch` accepts the request as it is. */
export type HttpMethod =
    | "GET"
    | "HEAD"
    | "POST"
    | "PUT"
    | "PATCH"
    | "DELETE"
    | "OPTIONS";

export type RequestOptions = {
    method?: HttpMethod;
    headers?: Record<string, string>;
    body?: string;
};

export type ApiResponse = {
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
};

export type FetchLike = (
    url: string,
    init?: RequestOptions,
) => Promise<ApiResponse>;

export class SignedOutError extends Error {
    constructor() {
        super("You have been signed out. Sign in again to continue.");
    }
}

/**
 * Makes requests to the scan service as the signed-in user. The native module renews the access token before it
 * expires, so a request after a long pause still goes through. When there is no session left, it reports the
 * sign-out and throws instead of sending an anonymous request.
 */
export const createAuthFetch = ({
    getAuth,
    baseUrl,
    onSignedOut,
    fetchImpl = fetch,
}: {
    /** Called per request, so an auth module created later is picked up. */
    getAuth: () => AuthPort;
    baseUrl: string;
    onSignedOut: () => void;
    fetchImpl?: FetchLike;
}) => {
    return async (path: string, init: RequestOptions = {}): Promise<ApiResponse> => {
        const token = await getAuth().accessToken();
        if (!token) {
            onSignedOut();
            throw new SignedOutError();
        }
        return fetchImpl(`${baseUrl}${path}`, {
            ...init,
            headers: {
                ...init.headers,
                Authorization: `Bearer ${token}`,
            },
        });
    };
};
