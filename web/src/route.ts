import { useSyncExternalStore } from "react";

export type Route = { page: "library" } | { page: "scan"; id: string } | { page: "design" } | { page: "writing" } | { page: "post"; slug: string };

// Scan ids are what the API accepts (handler.py SCAN_ID).
const SCAN_PATH = /^\/scans\/([A-Za-z0-9-]{1,64})\/?$/;
const POST_PATH = /^\/writing\/([a-z0-9-]{1,80})\/?$/;

export const parseRoute = (pathname: string): Route => {
    if (pathname === "/design") {
        return { page: "design" };
    }
    if (/^\/writing\/?$/.test(pathname)) {
        return { page: "writing" };
    }
    const post = POST_PATH.exec(pathname);
    if (post) {
        return { page: "post", slug: post[1] };
    }
    const match = SCAN_PATH.exec(pathname);
    return match ? { page: "scan", id: match[1] } : { page: "library" };
};

export const scanPath = (id: string) => `/scans/${id}`;

const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    window.addEventListener("popstate", listener);
    return () => {
        listeners.delete(listener);
        window.removeEventListener("popstate", listener);
    };
};

/**
 * Moves to a page of the app without reloading it; Back returns to the previous one. With replace, the current
 * entry is swapped instead, so Back skips it (used to drop a sign-in callback's single-use code from history).
 */
export const navigate = (path: string, options: { replace?: boolean } = {}) => {
    if (options.replace) {
        window.history.replaceState(null, "", path);
        listeners.forEach((listener) => listener());
    } else if (path !== window.location.pathname) {
        window.history.pushState(null, "", path);
        listeners.forEach((listener) => listener());
    }
    window.scrollTo(0, 0);
};

/** The current page, from the address bar. Two pages do not need a router library. */
export const usePathname = () => useSyncExternalStore(subscribe, () => window.location.pathname);
