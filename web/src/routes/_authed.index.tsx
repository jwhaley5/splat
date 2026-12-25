import { createFileRoute } from "@tanstack/react-router";
import { Authenticated } from "../auth/SignIn";
import { ScanLibrary } from "../scans/ScanLibrary";

export const Route = createFileRoute("/_authed/")({
    component: LibraryPage,
});

function LibraryPage() {
    const { session, api } = Route.useRouteContext();
    return (
        <Authenticated session={session}>
            <ScanLibrary api={api} />
        </Authenticated>
    );
}
