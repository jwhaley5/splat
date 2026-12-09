import { createContext, useContext, useState, useSyncExternalStore } from "react";
import type { AuthSession, SessionState } from "./session";

// The sign-in screen and the pieces around it: the session's state in React, the gate the scan pages sit behind,
// and the error a failed callback hands to the next sign-in attempt.

type SignInErrorValue = { message: string | undefined; setMessage: (message: string | undefined) => void };

const SignInErrorContext = createContext<SignInErrorValue>({ message: undefined, setMessage: () => undefined });

/** Keeps a callback's error across the route change that follows it. */
export const SignInErrorProvider = ({ children }: { children: React.ReactNode }) => {
    const [message, setMessage] = useState<string>();
    return <SignInErrorContext.Provider value={{ message, setMessage }}>{children}</SignInErrorContext.Provider>;
};

export const useSignInError = () => useContext(SignInErrorContext);

export const useSession = (session: AuthSession): SessionState => useSyncExternalStore(session.subscribe, session.state);

/** The scans' pages when signed in, the sign-in screen when not. /design and /writing stay open to everyone. */
export const Authenticated = ({ session, children }: { session: AuthSession; children: React.ReactNode }) => {
    const state = useSession(session);
    const { message } = useSignInError();
    return state.status === "signedIn" ? <>{children}</> : <SignIn session={session} error={message} />;
};

const SignIn = ({ session, error }: { session: AuthSession; error: string | undefined }) => (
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
            <button className="btn btn-primary" onClick={() => void session.signIn(window.location.pathname + window.location.search)}>
                Sign in with Google
            </button>
        </div>
    </div>
);

/** The Google photo when there is one, otherwise initials. */
export const UserAvatar = ({ name, email, picture }: { name?: string; email?: string; picture?: string }) => {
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
