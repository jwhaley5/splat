import { createFileRoute } from "@tanstack/react-router";

// The parent of the pages that need a session: the library and a scan's page. It adds no path, so their addresses
// are unchanged. Its beforeLoad waits for the renewal the root route started, so the page chooses between its
// content and the sign-in screen with the renewed session, not the one a reload left behind. It never redirects:
// Authenticated shows the sign-in screen at the same address, and signing in returns there.
export const Route = createFileRoute("/_authed")({
    beforeLoad: async ({ context }) => {
        if (context.session.state().status === "signedIn") {
            await context.session.accessToken();
        }
    },
});
