// Umeyama's least-squares similarity fit (1991) in 2D, in closed form, for the /learn/umeyama walkthrough.
// The pipeline runs the same method in 3D (splat/pipeline/src/splat_pipeline/align.py) to put COLMAP's camera path
// into ARKit's metres.

export type Vec = [number, number];
export type Mat = [[number, number], [number, number]];

export const DEG = Math.PI / 180;

export const rot = (angle: number): Mat => [
    [Math.cos(angle), -Math.sin(angle)],
    [Math.sin(angle), Math.cos(angle)],
];
export const apply = (m: Mat, v: Vec): Vec => [m[0][0] * v[0] + m[0][1] * v[1], m[1][0] * v[0] + m[1][1] * v[1]];
export const matmul = (a: Mat, b: Mat): Mat => [
    [a[0][0] * b[0][0] + a[0][1] * b[1][0], a[0][0] * b[0][1] + a[0][1] * b[1][1]],
    [a[1][0] * b[0][0] + a[1][1] * b[1][0], a[1][0] * b[0][1] + a[1][1] * b[1][1]],
];
export const det = (m: Mat) => m[0][0] * m[1][1] - m[0][1] * m[1][0];
export const add = (p: Vec, q: Vec): Vec => [p[0] + q[0], p[1] + q[1]];
export const sub = (p: Vec, q: Vec): Vec => [p[0] - q[0], p[1] - q[1]];
export const scale = (k: number, p: Vec): Vec => [k * p[0], k * p[1]];
export const mean = (points: Vec[]): Vec => scale(1 / points.length, points.reduce(add, [0, 0]));

/** An "F" drawn with 11 points, so a mirror image is easy to spot. */
export const PATTERN: Vec[] = [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 5], [2, 5], [3, 5], [1, 3], [2, 3]];
/** The lines that draw the F, as indexes into PATTERN. */
export const STROKES = [[0, 1, 2, 3, 4, 5, 6, 7, 8], [3, 9, 10]];
// Fixed "noise" so the picture does not jump about while a slider moves.
const NOISE: Vec[] = [[0.6, -0.3], [-0.4, 0.5], [0.2, 0.7], [-0.7, -0.2], [0.3, -0.6], [0.5, 0.4], [-0.3, -0.5], [0.7, 0.1], [-0.1, 0.6], [0.4, -0.7], [-0.6, 0.3]];

export type Made = { angleDeg: number; scale: number; tx: number; ty: number; noise: number };

export const DEFAULT_MADE: Made = { angleDeg: 35, scale: 1.3, tx: 6, ty: -3, noise: 0.15 };

/** The target cloud: the pattern turned, scaled, shifted and nudged; mirrored left to right when asked. */
export const makeTarget = (made: Made, mirror = false): Vec[] => {
    const r = rot(made.angleDeg * DEG);
    return PATTERN.map((p, i) => {
        const q = add(add(scale(made.scale, apply(r, p)), [made.tx, made.ty]), scale(made.noise, NOISE[i]));
        return mirror ? [-q[0], q[1]] : q;
    });
};

export type Fit = {
    n: number;
    meanX: Vec;
    meanY: Vec;
    /** Both clouds with their centres moved to the origin. */
    xc: Vec[];
    yc: Vec[];
    varX: number;
    varY: number;
    /** Cross-covariance, (1/n) sum of y' x'^T. */
    cov: Mat;
    /** cov = rot(uAngle) diag(d1, d2) rot(vAngle); d2 is negative when the best orthogonal map is a mirror. */
    uAngle: number;
    vAngle: number;
    d1: number;
    d2: number;
    /** tr(DS): the alignment strength once the sign guard has done its job. */
    strength: number;
    scale: number;
    rotation: Mat;
    angle: number;
    translation: Vec;
    /** Mean squared miss left at the best fit. */
    error: number;
};

/**
 * The best scale, rotation and shift mapping x onto y in the least-squares sense, with Umeyama's guard against a
 * mirror. In 2D the SVD has a closed form: split cov into its rotation-like and reflection-like parts.
 */
export const fit = (x: Vec[], y: Vec[]): Fit => {
    const n = x.length;
    const meanX = mean(x);
    const meanY = mean(y);
    const xc = x.map((p) => sub(p, meanX));
    const yc = y.map((p) => sub(p, meanY));
    let varX = 0;
    let varY = 0;
    const c: Mat = [
        [0, 0],
        [0, 0],
    ];
    for (let i = 0; i < n; i++) {
        varX += xc[i][0] ** 2 + xc[i][1] ** 2;
        varY += yc[i][0] ** 2 + yc[i][1] ** 2;
        c[0][0] += yc[i][0] * xc[i][0];
        c[0][1] += yc[i][0] * xc[i][1];
        c[1][0] += yc[i][1] * xc[i][0];
        c[1][1] += yc[i][1] * xc[i][1];
    }
    varX /= n;
    varY /= n;
    const cov: Mat = [
        [c[0][0] / n, c[0][1] / n],
        [c[1][0] / n, c[1][1] / n],
    ];
    // cov = E*I + H*J  +  F*K + G*L, where I, J are rotation-like and K, L reflection-like parts.
    const e = (cov[0][0] + cov[1][1]) / 2;
    const f = (cov[0][0] - cov[1][1]) / 2;
    const g = (cov[1][0] + cov[0][1]) / 2;
    const h = (cov[1][0] - cov[0][1]) / 2;
    const q = Math.hypot(e, h);
    const r = Math.hypot(f, g);
    const reflectAngle = Math.atan2(g, f);
    const angle = Math.atan2(h, e);
    // Umeyama's sign guard keeps the rotation part: tr(DS) = d1 + d2 when det(cov) >= 0, d1 - |d2| otherwise, = 2q.
    const strength = 2 * q;
    const fitScale = strength / varX;
    const rotation = rot(angle);
    const translation = sub(meanY, scale(fitScale, apply(rotation, meanX)));
    return {
        n,
        meanX,
        meanY,
        xc,
        yc,
        varX,
        varY,
        cov,
        uAngle: (angle + reflectAngle) / 2,
        vAngle: (angle - reflectAngle) / 2,
        d1: q + r,
        d2: q - r,
        strength,
        scale: fitScale,
        rotation,
        angle,
        translation,
        error: varY - (strength * strength) / varX,
    };
};

/** Mean squared miss of the centred clouds for a given scale and rotation. */
export const errorOf = (f: Fit, s: number, r: Mat) =>
    f.xc.reduce((sum, p, i) => {
        const d = sub(f.yc[i], scale(s, apply(r, p)));
        return sum + d[0] ** 2 + d[1] ** 2;
    }, 0) / f.n;

/** The naive orthogonal map U V^T, which is a mirror whenever det(cov) < 0. */
export const naiveRotation = (f: Fit): Mat => matmul(matmul(rot(f.uAngle), [[1, 0], [0, Math.sign(f.d2) || 1]]), rot(f.vAngle));

/** The naive fit's scale: (d1 + |d2|) / varX, the strength it claims by allowing the mirror. */
export const naiveScale = (f: Fit) => (f.d1 + Math.abs(f.d2)) / f.varX;

/** Error as a function of the angle tried, at the best scale: a single wave, upside down. */
export const errorAtAngle = (f: Fit, angle: number) => {
    const a = f.cov[0][0] + f.cov[1][1];
    const b = f.cov[1][0] - f.cov[0][1];
    return f.varY + f.scale ** 2 * f.varX - 2 * f.scale * (Math.cos(angle) * a + Math.sin(angle) * b);
};

/** Error as a function of the scale tried, with the best rotation: a parabola. */
export const errorAtScale = (f: Fit, s: number) => f.varY - 2 * s * f.strength + s * s * f.varX;
