import { createFileRoute, notFound } from "@tanstack/react-router";
import { Authenticated } from "../auth/SignIn";
import { isScanId } from "../routeParams";
import { ScanDetail } from "../scans/ScanDetail";

export const Route = createFileRoute("/_authed/scans/$id")({
    beforeLoad: ({ params }) => {
        if (!isScanId(params.id)) {
            throw notFound();
        }
    },
    component: ScanPage,
});

function ScanPage() {
    const { id } = Route.useParams();
    const { session, api } = Route.useRouteContext();
    return (
        <Authenticated session={session}>
            <ScanDetail api={api} id={id} />
        </Authenticated>
    );
}
