import { afterEach, describe, expect, it, vi } from "vitest";
import { navigate, parseRoute, scanPath } from "./route";

const setupWindow = (pathname: string, search = "") => {
    const history = { pushState: vi.fn(), replaceState: vi.fn() };
    const scrollTo = vi.fn();
    vi.stubGlobal("window", { location: { pathname, search }, history, scrollTo });
    return { history, scrollTo };
};

afterEach(() => vi.unstubAllGlobals());

describe("route", () => {
    it("opens a scan from its address and everything else as the library", () => {
        expect(parseRoute("/scans/1000000000000-3e112c8b")).toEqual({ page: "scan", id: "1000000000000-3e112c8b" });
        expect(parseRoute("/scans/room-test-1/")).toEqual({ page: "scan", id: "room-test-1" });
        expect(parseRoute("/")).toEqual({ page: "library" });
        expect(parseRoute("/scans/")).toEqual({ page: "library" });
        expect(parseRoute("/scans/bad id")).toEqual({ page: "library" });
        expect(parseRoute("/scans/a/b")).toEqual({ page: "library" });
    });

    it("opens the writing index and posts", () => {
        expect(parseRoute("/writing")).toEqual({ page: "writing" });
        expect(parseRoute("/writing/")).toEqual({ page: "writing" });
        expect(parseRoute("/writing/umeyama")).toEqual({ page: "post", slug: "umeyama" });
        expect(parseRoute("/writing/Bad_Slug")).toEqual({ page: "library" });
        expect(parseRoute("/design")).toEqual({ page: "design" });
    });

    it("builds the address it parses", () => {
        expect(parseRoute(scanPath("100-aaa"))).toEqual({ page: "scan", id: "100-aaa" });
    });

    it("pushes a new page and does not push the page already showing", () => {
        const { history } = setupWindow("/scans/100-aaa");
        navigate("/scans/100-aaa");
        expect(history.pushState).not.toHaveBeenCalled();
        navigate("/scans/200-bbb");
        expect(history.pushState).toHaveBeenCalledWith(null, "", "/scans/200-bbb");
    });

    it("replaces the current entry even when only the query differs", () => {
        const { history, scrollTo } = setupWindow("/", "?code=abc&state=xyz");
        navigate("/", { replace: true });
        expect(history.replaceState).toHaveBeenCalledWith(null, "", "/");
        expect(history.pushState).not.toHaveBeenCalled();
        expect(scrollTo).toHaveBeenCalledWith(0, 0);
    });
});
