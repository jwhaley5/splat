import { apiConfig } from "@/config.local";
import { createAuthFetch } from "./authFetch";
import { getAuth, markSignedOut } from "./session";

const unsupported = { accessToken: async () => undefined };

/** Requests to the scan service as the signed-in user. */
export const authedFetch = createAuthFetch({
    get auth() {
        return getAuth() ?? unsupported;
    },
    baseUrl: apiConfig.url,
    onSignedOut: markSignedOut,
});
