import { apiConfig, authConfig } from "@/config.local";

/**
 * Whether this build carries the placeholder settings from `src/config.local.example.ts` rather than real ones.
 * `scripts/ensure-config.sh` copies the example in so `bun run typecheck` works on a fresh checkout; a build made
 * from that copy cannot reach the service, so the sign-in screen says how to fix it instead of failing on the network.
 */
export const usingPlaceholderConfig =
    authConfig.clientId === "replace-me" || apiConfig.url.includes("example.execute-api");
