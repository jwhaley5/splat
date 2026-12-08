import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createApi } from "./api";
import { App } from "./App";
import { browserSession } from "./auth/session";
import { readConfig } from "./config";
import "./styles.css";

const config = readConfig();
const root = createRoot(document.getElementById("root")!);

if ("missing" in config) {
    root.render(
        <main className="mx-auto max-w-xl p-8">
            <div role="alert" className="alert alert-warning">
                <span>
                    Missing settings: {config.missing.join(", ")}. Run <code>npm run config:write</code> with
                    AWS_PROFILE set, then restart <code>npm run dev</code>.
                </span>
            </div>
        </main>,
    );
} else {
    // One session for the page's lifetime, outside React, so StrictMode's double renders share it.
    const session = browserSession(config);
    root.render(
        <StrictMode>
            <App session={session} api={createApi(config.apiUrl, session)} />
        </StrictMode>,
    );
}
