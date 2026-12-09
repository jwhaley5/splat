import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useSignInError } from "../auth/SignIn";
import { SignInError } from "../auth/session";

export const Route = createFileRoute("/auth/callback")({
    component: CallbackPage,
});

/** Completes sign-in from the address bar, then returns to the page the user came from. */
function CallbackPage() {
    const { session } = Route.useRouteContext();
    const navigate = useNavigate();
    const { setMessage } = useSignInError();

    useEffect(() => {
        session
            .completeSignIn(window.location.search)
            .then((returnTo) => {
                // A link opened while signed out comes back to its page, and replacing the callback entry keeps
                // the used code out of the address bar and history.
                void navigate({ href: returnTo, replace: true });
            })
            .catch((error) => {
                setMessage(error instanceof SignInError ? error.message : "Sign-in could not be completed.");
                // Drop the code from the address bar so a reload does not try to use it twice.
                void navigate({ href: "/", replace: true });
            });
    }, [session, navigate, setMessage]);

    return (
        <div className="flex justify-center py-24">
            <span className="loading loading-spinner loading-lg" aria-label="Signing in" />
        </div>
    );
}
