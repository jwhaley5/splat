import { useEffect, useState, useSyncExternalStore } from "react";
import type { Api } from "./api";
import { type AuthSession, SignInError } from "./auth/session";
import { DesignSystem } from "./design/DesignSystem";
import { PostLayout } from "./writing/PostLayout";
import { postBySlug } from "./writing/posts";
import { WritingIndex } from "./writing/WritingIndex";
import { navigate, parseRoute, usePathname } from "./route";
import { ScanDetail } from "./scans/ScanDetail";
import { ScanLibrary } from "./scans/ScanLibrary";

const CALLBACK_PATH = "/auth/callback";

export const App = ({ session, api }: { session: AuthSession; api: Api }) => {
    const state = useSyncExternalStore(session.subscribe, session.state);
    const [signInError, setSignInError] = useState<string>();
    const route = parseRoute(usePathname());
    const [completing, setCompleting] = useState(window.location.pathname === CALLBACK_PATH);

    useEffect(() => {
        if (window.location.pathname !== CALLBACK_PATH) {
            // A reload: renew the access token now so the email shows and a dead session signs out at once.
            if (session.state().status === "signedIn") {
                void session.accessToken();
            }
            return;
        }
        session
            .completeSignIn(window.location.search)
            .then((returnTo) => {
                // A link opened while signed out comes back to its page, and replacing the callback entry keeps
                // the used code out of the address bar and history.
                navigate(returnTo, { replace: true });
            })
            .catch((error) => {
                setSignInError(error instanceof SignInError ? error.message : "Sign-in could not be completed.");
                // Drop the code from the address bar so a reload does not try to use it twice.
                window.history.replaceState(null, "", "/");
            })
            .finally(() => setCompleting(false));
    }, [session]);

    return (
        <div className="bg-base-100 min-h-screen">
            <header className="navbar bg-base-200 border-base-300 border-b px-4">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                    <a
                        href="/"
                        className="text-lg font-semibold"
                        onClick={(event) => {
                            event.preventDefault();
                            navigate("/");
                        }}
                    >
                        Splat Studio
                    </a>
                    <a
                        href="/writing"
                        className="btn btn-ghost btn-sm"
                        onClick={(event) => {
                            event.preventDefault();
                            navigate("/writing");
                        }}
                    >
                        Writing
                    </a>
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
                {route.page === "design" ? (
                    // Open without signing in: it shows no account data.
                    <DesignSystem />
                ) : route.page === "writing" ? (
                    <WritingIndex />
                ) : route.page === "post" ? (
                    <PostPage slug={route.slug} />
                ) : completing ? (
                    <div className="flex justify-center py-24">
                        <span className="loading loading-spinner loading-lg" aria-label="Signing in" />
                    </div>
                ) : state.status === "signedIn" ? (
                    route.page === "scan" ? (
                        <ScanDetail api={api} id={route.id} />
                    ) : (
                        <ScanLibrary api={api} />
                    )
                ) : (
                    <SignIn
                        onSignIn={() => void session.signIn(window.location.pathname + window.location.search)}
                        error={signInError}
                    />
                )}
            </main>
        </div>
    );
};

/** A post by its address, or a short note when there is no such post. Posts are public, like /design. */
const PostPage = ({ slug }: { slug: string }) => {
    const post = postBySlug(slug);
    return post ? (
        <PostLayout post={post} />
    ) : (
        <div role="alert" className="alert alert-soft mx-auto max-w-3xl">
            <span>There is no post at this address.</span>
        </div>
    );
};

/** The Google photo when there is one, otherwise initials. */
const UserAvatar = ({ name, email, picture }: { name?: string; email?: string; picture?: string }) => {
    const [failed, setFailed] = useState(false);
    const label = name ?? email ?? "Signed in";
    const initials = (name ?? email ?? "?")
        .split(/[\s@.]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("");
    return picture && !failed ? (
        <div className="avatar shrink-0">
            <div className="w-8 rounded-full">
                {/* Google's photo host refuses some requests that carry a referrer. */}
                <img src={picture} alt={label} referrerPolicy="no-referrer" onError={() => setFailed(true)} />
            </div>
        </div>
    ) : (
        <div className="avatar avatar-placeholder shrink-0" aria-label={label} role="img">
            <div className="bg-neutral text-neutral-content w-8 rounded-full">
                <span className="text-xs">{initials}</span>
            </div>
        </div>
    );
};

const SignIn = ({ onSignIn, error }: { onSignIn: () => void; error: string | undefined }) => (
    <div className="hero py-24">
        <div className="hero-content max-w-md flex-col text-center">
            <h1 className="text-3xl font-bold">Your scans</h1>
            <p className="text-base-content/70">
                Sign in with the Google account you use in Splat Studio on your phone to see the same scans.
            </p>
            {error && (
                <div role="alert" className="alert alert-error w-full">
                    <span>{error}</span>
                </div>
            )}
            <button className="btn btn-primary" onClick={onSignIn}>
                Sign in with Google
            </button>
        </div>
    </div>
);
