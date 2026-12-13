import { describe, expect, it } from "vitest";
import { superSplatUrl } from "./supersplat";

describe("SuperSplat link", () => {
    const signed = "https://example-bucket.s3.us-east-1.amazonaws.com/scans/1/output/scene.ply?X-Amz-Signature=a%2Bb";

    it("opens the editor with the splat as a new tab's file", () => {
        const link = new URL(superSplatUrl(signed, "scene.ply"));
        expect(`${link.origin}${link.pathname}`).toBe("https://superspl.at/editor");
        expect(link.searchParams.get("filename")).toBe("scene.ply");
        // One decode, as SuperSplat does it, leaves the signed link's own encoding intact for its second decode.
        expect(decodeURIComponent(link.searchParams.get("load") ?? "")).toBe(signed);
    });

    it("encodes the filename too", () => {
        const link = new URL(superSplatUrl(signed, "Kitchen scene.ply"));
        expect(link.searchParams.get("filename")).toBe("Kitchen scene.ply");
    });
});
