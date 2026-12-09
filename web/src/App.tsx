import { RouterProvider } from "@tanstack/react-router";
import type { Api } from "./api";
import type { AuthSession } from "./auth/session";
import { router } from "./router";

export const App = ({ session, api }: { session: AuthSession; api: Api }) => (
    <RouterProvider router={router} context={{ session, api }} />
);
