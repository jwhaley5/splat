import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { isPostSlug, isScanId } from "./routeParams";
import { routeTree } from "./routeTree.gen";
import type { RouterContext } from "./routes/__root";

// Matching is what the address bar's path becomes; the route components then gate the signed-in pages.
const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    context: {} as RouterContext,
    scrollRestoration: false,
});

const matched = (pathname: string) => router.matchRoutes(pathname).map((match) => match.routeId);

// The route that renders the page: the deepest match, when it covers the whole path. Matching is fuzzy, so
// /scans/a/b still matches /scans/$id for its first segments; the leftover segment makes the address not found,
// which the root's notFoundComponent shows as the library.
const page = (pathname: string) => {
    const deepest = router.matchRoutes(pathname).at(-1);
    const covered = deepest?.pathname.replace(/\/$/, "") === pathname.replace(/\/$/, "");
    return covered && deepest?.routeId !== "__root__" ? deepest?.routeId : "not found";
};

describe("routes", () => {
    it("opens a scan from its address", () => {
        expect(matched("/scans/1000000000000-3e112c8b")).toContain("/_authed/scans/$id");
        expect(matched("/scans/room-test-1/")).toContain("/_authed/scans/$id");
        expect(router.buildLocation({ to: "/scans/$id", params: { id: "100-aaa" } }).href).toBe("/scans/100-aaa");
    });

    it("does not match scan addresses the API would reject", () => {
        expect(page("/scans/")).toBe("not found");
        expect(page("/scans/a/b")).toBe("not found");
        expect(isScanId("1000000000000-3e112c8b")).toBe(true);
        expect(isScanId("room-test-1")).toBe(true);
        expect(isScanId("bad id")).toBe(false);
        expect(isScanId("")).toBe(false);
    });

    it("opens the writing index and posts", () => {
        expect(matched("/writing")).toEqual(expect.arrayContaining(["/writing", "/writing/"]));
        expect(matched("/writing/")).toEqual(expect.arrayContaining(["/writing", "/writing/"]));
        expect(matched("/writing/umeyama")).toEqual(expect.arrayContaining(["/writing", "/writing/$slug"]));
        expect(isPostSlug("umeyama")).toBe(true);
        expect(isPostSlug("Bad_Slug")).toBe(false);
        expect(matched("/design")).toContain("/design");
    });

    it("opens the sign-in callback outside the signed-in pages", () => {
        expect(matched("/auth/callback")).toContain("/auth/callback");
    });

    it("opens the library at / and for unknown addresses", () => {
        expect(page("/")).toBe("/_authed/");
        expect(page("/nowhere")).toBe("not found");
        expect(page("/writing/umeyama/extra")).toBe("not found");
        // Invalid ids and slugs match their route, whose beforeLoad then throws notFound().
        expect(page("/scans/bad%20id")).toBe("/_authed/scans/$id");
    });
});
