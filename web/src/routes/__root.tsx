import { createRootRouteWithContext, Link, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";
import type { Api } from "../api";
import { Authenticated, SignInErrorProvider, UserAvatar, useSession } from "../auth/SignIn";
import type { AuthSession } from "../auth/session";
import { ScanLibrary } from "../scans/ScanLibrary";

export type RouterContext = { session: AuthSession; api: Api };

export const Route = createRootRouteWithContext<RouterContext>()({
    component: RootLayout,
    notFoundComponent: NotFound,
});

function RootLayout() {
    const { session } = Route.useRouteContext();
    const state = useSession(session);

    useEffect(() => {
        // A reload: renew the access token now so the email shows and a dead session signs out at once.
        // The callback page signs in instead and must not refresh a previous session's token.
        if (window.location.pathname !== "/auth/callback" && session.state().status === "signedIn") {
            void session.accessToken();
        }
    }, [session]);

    return (
        <SignInErrorProvider>
            <div className="bg-base-100 min-h-screen">
                <header className="navbar bg-base-200 border-base-300 border-b px-4">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                        <Link to="/" className="text-lg font-semibold">
                            Splat Studio
                        </Link>
                        <Link to="/writing" className="btn btn-ghost btn-sm">
                            Writing
                        </Link>
                    </div>
                    {state.status === "signedIn" && (
                        <div className="flex min-w-0 items-center gap-3">
                            <UserAvatar name={state.name} email={state.email} picture={state.picture} />
                            <div className="hidden min-w-0 flex-col text-sm leading-tight sm:flex">
                                {state.name && <span className="truncate font-medium">{state.name}</span>}
                                {state.email && <span className="text-base-content/60 truncate">{state.email}</span>}
                            </div>
                            <button className="btn btn-ghost btn-sm" onClick={() => void session.signOut()}>
                                Sign out
                            </button>
                        </div>
                    )}
                </header>
                <main className="mx-auto max-w-screen-2xl p-4 sm:p-6">
                    <Outlet />
                </main>
            </div>
        </SignInErrorProvider>
    );
}

/** Unknown addresses show the library, as the old path parser did; the library still needs a signed-in session. */
function NotFound() {
    const { session, api } = Route.useRouteContext();
    return (
        <Authenticated session={session}>
            <ScanLibrary api={api} />
        </Authenticated>
    );
}
