import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import type { RouterContext } from "./routes/__root";

export const router = createRouter({
    routeTree,
    defaultPreload: "intent",
    scrollRestoration: true,
    // RouterProvider fills this in with the live session and API before the first match renders.
    context: {} as RouterContext,
});

declare module "@tanstack/react-router" {
    interface Register {
        router: typeof router;
    }
}
