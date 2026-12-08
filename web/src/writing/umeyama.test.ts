import { describe, expect, it } from "vitest";
import { apply, DEFAULT_MADE, DEG, det, errorAtAngle, errorAtScale, errorOf, fit, makeTarget, naiveRotation, naiveScale, PATTERN, rot } from "./umeyama";

describe("umeyama fit", () => {
    it("recovers the exact rotation, scale and shift without noise", () => {
        const made = { angleDeg: -120, scale: 0.7, tx: -4, ty: 2.5, noise: 0 };
        const f = fit(PATTERN, makeTarget(made));
        expect(f.angle / DEG).toBeCloseTo(-120, 6);
        expect(f.scale).toBeCloseTo(0.7, 6);
        expect(f.translation[0]).toBeCloseTo(-4, 6);
        expect(f.translation[1]).toBeCloseTo(2.5, 6);
        expect(f.error).toBeCloseTo(0, 9);
    });

    it("finds the bottom of the error bowl and the parabola", () => {
        const f = fit(PATTERN, makeTarget(DEFAULT_MADE));
        for (const delta of [-5, -1, 1, 5]) {
            expect(errorAtAngle(f, f.angle + delta * DEG)).toBeGreaterThan(errorAtAngle(f, f.angle));
            expect(errorAtScale(f, f.scale + delta * 0.01)).toBeGreaterThan(errorAtScale(f, f.scale));
        }
        expect(errorAtAngle(f, f.angle)).toBeCloseTo(f.error, 9);
        expect(errorOf(f, f.scale, f.rotation)).toBeCloseTo(f.error, 9);
    });

    it("splits the covariance into rotate, stretch, rotate whose angles add up to the best angle", () => {
        const f = fit(PATTERN, makeTarget(DEFAULT_MADE));
        const rebuilt = [[1, 0], [0, 1]].map((e) => apply(rot(f.uAngle), apply([[f.d1, 0], [0, f.d2]], apply(rot(f.vAngle), e as [number, number]))));
        expect(rebuilt[0][0]).toBeCloseTo(f.cov[0][0], 9);
        expect(rebuilt[0][1]).toBeCloseTo(f.cov[1][0], 9);
        expect(rebuilt[1][0]).toBeCloseTo(f.cov[0][1], 9);
        expect(rebuilt[1][1]).toBeCloseTo(f.cov[1][1], 9);
        expect(f.uAngle + f.vAngle).toBeCloseTo(f.angle, 9);
    });

    it("never returns a mirror, where the naive U V^T does", () => {
        const f = fit(PATTERN, makeTarget(DEFAULT_MADE, true));
        expect(det(f.cov)).toBeLessThan(0);
        expect(det(f.rotation)).toBeCloseTo(1, 9);
        expect(det(naiveRotation(f))).toBeCloseTo(-1, 9);
        // The mirror fits mirrored points better, which is exactly the trap.
        expect(errorOf(f, naiveScale(f), naiveRotation(f))).toBeLessThan(f.error);
    });

    it("agrees with the naive answer when the data is a true rotation", () => {
        const f = fit(PATTERN, makeTarget(DEFAULT_MADE));
        expect(det(naiveRotation(f))).toBeCloseTo(1, 9);
        expect(naiveScale(f)).toBeCloseTo(f.scale, 9);
    });
});
