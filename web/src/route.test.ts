import { describe, expect, it } from "vitest";
import { parseRoute, scanPath } from "./route";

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
});
