import { describe, expect, it } from "vitest";
import {
    baseChannel,
    compositePixel,
    contour2D,
    countingSortFarFirst,
    covariance2D,
    decodeGaussian,
    fragmentAlpha,
    meanVariance,
    projectExactSamples,
    projectLinear,
    screenEllipse,
    seeded,
    turnAboutZ,
    type Blob,
} from "./splat";

describe("the viewer's maths", () => {
    it("decodes sizes from logs, opacity from a logit and bakes R S Sᵀ Rᵀ", () => {
        const g = decodeGaussian(0, [Math.log(2), Math.log(3), 0], [1, 0, 0, 0])!;
        expect(g.opacity).toBeCloseTo(0.5);
        expect(g.covariance.xx).toBeCloseTo(4);
        expect(g.covariance.yy).toBeCloseTo(9);
        expect(g.covariance.zz).toBeCloseTo(1);
        expect(g.covariance.xy).toBeCloseTo(0);
    });

    it("turns the covariance with the quaternion: a quarter turn about z swaps x and y", () => {
        const g = decodeGaussian(2, [Math.log(2), Math.log(3), 0], turnAboutZ(90))!;
        expect(g.covariance.xx).toBeCloseTo(9);
        expect(g.covariance.yy).toBeCloseTo(4);
        // An unnormalised quaternion gives the same answer: makeSplat normalises it.
        const scaled = decodeGaussian(2, [Math.log(2), Math.log(3), 0], turnAboutZ(90).map((q) => q * 5) as [number, number, number, number])!;
        expect(scaled.covariance.xx).toBeCloseTo(9);
    });

    it("drops the Gaussians the viewer drops", () => {
        expect(decodeGaussian(-6, [0, 0, 0], [1, 0, 0, 0])).toBeNull(); // opacity 0.25%, under 1/255
        expect(decodeGaussian(0, [0, 0, 0], [0, 0, 0, 0])).toBeNull();
        expect(decodeGaussian(Number.NaN, [0, 0, 0], [1, 0, 0, 0])).toBeNull();
        expect(baseChannel(0)).toBe(0.5);
    });

    it("finds the screen ellipse's axes", () => {
        expect(screenEllipse(9, 0, 4)).toEqual({ major: 9, minor: 4, axis: [1, 0] });
        const tilted = screenEllipse(5, 2, 2); // eigenvalues 6 and 1
        expect(tilted.major).toBeCloseTo(6);
        expect(tilted.minor).toBeCloseTo(1);
        expect(tilted.axis[0] * 2 + tilted.axis[1] * 1).toBeCloseTo(Math.sqrt(5)); // along (2, 1)
        expect(screenEllipse(0, 0, 0).minor).toBe(0.1);
    });

    it("builds a turned 2D covariance and walks its contour", () => {
        const { a, b, c } = covariance2D(2, 1, 90);
        expect(a).toBeCloseTo(1);
        expect(c).toBeCloseTo(4);
        expect(b).toBeCloseTo(0);
        const ring = contour2D(0, 0, 4, 0, 1, 1, 4);
        expect(ring[0][0]).toBeCloseTo(2);
        expect(ring[1][1]).toBeCloseTo(1);
    });

    it("fades to nothing by 3 standard deviations for a faint Gaussian", () => {
        expect(fragmentAlpha(1, 0)).toBe(1);
        expect(fragmentAlpha(1, 9)).toBeCloseTo(Math.exp(-4.5));
        expect(fragmentAlpha(0.3, 9)).toBe(0); // 0.3 × e^-4.5 is under 1/255
    });

    it("matches the exact projection when the Gaussian is small and far", () => {
        const linear = projectLinear(0.5, 4, 0.01, 0.002, 0.02, 500, 640)!;
        const exact = meanVariance(projectExactSamples(0.5, 4, 0.01, 0.002, 0.02, 500, 640, 20000));
        expect(exact.mean).toBeCloseTo(linear.centre, 0);
        expect(Math.abs(exact.variance - linear.variance) / linear.variance).toBeLessThan(0.05);
        expect(projectLinear(0, 0.005, 1, 0, 1, 500, 640)).toBeNull();
    });

    it("sorts farthest first, as a full sort would", () => {
        const random = seeded(3);
        const depths = Float32Array.from({ length: 5000 }, () => random() * 20);
        const order = countingSortFarFirst(depths);
        for (let i = 1; i < order.length; i++) {
            // Within one bucket the order is arbitrary, so allow one bucket of slack.
            expect(depths[order[i - 1]]).toBeGreaterThanOrEqual(depths[order[i]] - 20 / 65535);
        }
        expect(new Set(order).size).toBe(depths.length);
    });

    it("needs back-to-front order: the same blend in the other order lets the far blob cover the near one", () => {
        const near: Blob = { x: 0, y: 0, depth: 1, sx: 1, sy: 1, angle: 0, opacity: 0.95, rgb: [1, 0, 0] };
        const far: Blob = { x: 0, y: 0, depth: 2, sx: 1, sy: 1, angle: 0, opacity: 0.95, rgb: [0, 0, 1] };
        const right = compositePixel([far, near], 0, 0, [0, 0, 0]);
        const wrong = compositePixel([near, far], 0, 0, [0, 0, 0]);
        expect(right[0]).toBeGreaterThan(0.9);
        expect(wrong[2]).toBeGreaterThan(0.9);
    });
});
