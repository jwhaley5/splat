import { createRootRouteWithContext, Link, Outlet } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { Api } from "../api";
import { Authenticated, SignInErrorProvider, UserAvatar, useSession } from "../auth/SignIn";
import type { AuthSession } from "../auth/session";
import { ScanLibrary } from "../scans/ScanLibrary";

export type RouterContext = { session: AuthSession; api: Api };

export const Route = createRootRouteWithContext<RouterContext>()({
    // Renew a stored session before anything renders, but do not wait for it: public pages such as /writing show at
    // once and the header catches up. The pages that need a session wait in _authed. accessToken() answers from
    // memory while the token is valid and shares one refresh while it runs, so running on every navigation is cheap.
    // The callback page signs in instead and must not refresh a previous session's token.
    beforeLoad: ({ context, location }) => {
        if (location.pathname !== "/auth/callback" && context.session.state().status === "signedIn") {
            void context.session.accessToken();
        }
    },
    component: RootLayout,
    notFoundComponent: NotFound,
});

function RootLayout() {
    const { session } = Route.useRouteContext();
    const state = useSession(session);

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

/**
 * Unknown addresses show the library, as the old path parser did; the library still needs a signed-in session.
 * They sit outside _authed, so they wait for the renewal here, the same way.
 */
function NotFound() {
    const { session, api } = Route.useRouteContext();
    const renewed = useRenewed(session);
    return renewed ? (
        <Authenticated session={session}>
            <ScanLibrary api={api} />
        </Authenticated>
    ) : (
        <div className="flex justify-center py-24">
            <span className="loading loading-spinner loading-lg" aria-label="Checking your session" />
        </div>
    );
}

/** False while a stored session is being renewed. accessToken() never rejects: a refused refresh signs out. */
function useRenewed(session: RouterContext["session"]): boolean {
    const [renewed, setRenewed] = useState(session.state().status !== "signedIn");
    useEffect(() => {
        if (session.state().status !== "signedIn") {
            setRenewed(true);
            return;
        }
        let current = true;
        void session.accessToken().then(() => current && setRenewed(true));
        return () => {
            current = false;
        };
    }, [session]);
    return renewed;
}
