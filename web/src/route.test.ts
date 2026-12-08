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

    it("builds the address it parses", () => {
        expect(parseRoute(scanPath("100-aaa"))).toEqual({ page: "scan", id: "100-aaa" });
    });
});
