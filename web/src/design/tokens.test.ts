import { describe, expect, it } from "vitest";
import { tokens } from "./tokens.generated";

const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};

const c = tokens.colors;
const SURFACES = ["base-100", "base-200", "base-300"] as const;

describe("design tokens", () => {
    // That both apps' copies match design/tokens.json is checked by `npm test` (generate.mjs --check) before this runs.

    it("give readable body, muted and subtle text on every surface (WCAG 4.5:1)", () => {
        for (const surface of SURFACES) {
            for (const text of [c["base-content"], tokens.derived.textMuted, tokens.derived.textSubtle]) {
                expect(contrast(text, c[surface]), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
            }
        }
    });

    it("give readable content on every coloured fill", () => {
        for (const name of ["primary", "secondary", "accent", "neutral", "info", "success", "warning", "error"] as const) {
            expect(contrast(c[`${name}-content`], c[name]), name).toBeGreaterThanOrEqual(4.5);
        }
    });

    it("keep status colours readable as text on cards", () => {
        for (const name of ["primary", "info", "success", "warning", "error"] as const) {
            expect(contrast(c[name], c["base-200"]), name).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(tokens.derived.errorLight, c["base-200"])).toBeGreaterThanOrEqual(4.5);
    });
});
