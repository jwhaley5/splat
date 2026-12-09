// The phone viewer's maths, ported line for line so the post's figures run the same formulas:
// SplatStudio/Modules/SplatView/ios/SplatCloud.swift (makeSplat) and SplatRenderer.swift (the Metal shaders and sort).

/** The spherical-harmonic degree-0 constant: f_dc is stored around grey, scaled by it. */
export const SH_C0 = 0.28209479177387814;

/** Below this a fragment, or a whole Gaussian, adds less than one step of an 8-bit channel. */
export const MIN_ALPHA = 1 / 255;

/** The 2D low-pass the vertex shader adds to the screen covariance, in pixels squared: no splat is thinner than a pixel. */
export const DILATION = 0.3;

/** Depth buckets of the counting sort: 16-bit keys. */
export const BUCKETS = 65536;

export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** f_dc as a colour channel, unclamped: the shader adds view-dependent colour first and clamps the sum. */
export const baseChannel = (dc: number) => 0.5 + SH_C0 * dc;

export type Covariance3 = { xx: number; xy: number; xz: number; yy: number; yz: number; zz: number };

/**
 * One Gaussian as the file stores it, decoded as makeSplat does: opacity from a logit, sizes from logs (capped at
 * e^10), a w-first quaternion normalised, and the covariance baked as R S Sᵀ Rᵀ. Null when the viewer drops it.
 */
export const decodeGaussian = (opacityLogit: number, logScales: [number, number, number], quaternion: [number, number, number, number]) => {
    const values = [opacityLogit, ...logScales, ...quaternion];
    if (values.some((v) => !Number.isFinite(v))) {
        return null;
    }
    const opacity = sigmoid(opacityLogit);
    if (opacity < MIN_ALPHA) {
        return null;
    }
    const [sx, sy, sz] = logScales.map((s) => Math.exp(Math.min(s, 10)));
    const length = Math.hypot(...quaternion);
    if (length < 1e-8) {
        return null;
    }
    const [w, x, y, z] = quaternion.map((q) => q / length);
    // Rotation columns scaled by the Gaussian's size: covariance = M Mᵀ.
    const r0 = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)].map((v) => v * sx);
    const r1 = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)].map((v) => v * sy);
    const r2 = [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)].map((v) => v * sz);
    const dot = (i: number, j: number) => r0[i] * r0[j] + r1[i] * r1[j] + r2[i] * r2[j];
    const covariance: Covariance3 = { xx: dot(0, 0), xy: dot(0, 1), xz: dot(0, 2), yy: dot(1, 1), yz: dot(1, 2), zz: dot(2, 2) };
    return { opacity, scales: [sx, sy, sz] as const, covariance };
};

/** A quaternion (w first) for a turn of `degrees` about the camera's view axis. */
export const turnAboutZ = (degrees: number): [number, number, number, number] => {
    const half = (degrees * Math.PI) / 360;
    return [Math.cos(half), 0, 0, Math.sin(half)];
};

/**
 * The screen ellipse of a 2x2 covariance, as the vertex shader finds it: eigenvalues (floored at 0.1 px²) and the
 * major axis. The quad drawn for the Gaussian reaches 3 standard deviations along each axis.
 */
export const screenEllipse = (c00: number, c01: number, c11: number) => {
    const mid = 0.5 * (c00 + c11);
    const spread = Math.sqrt(Math.max(0.1, mid * mid - (c00 * c11 - c01 * c01)));
    const major = mid + spread;
    const minor = Math.max(mid - spread, 0.1);
    let axis: [number, number];
    if (Math.abs(c01) < 1e-7) {
        axis = c00 >= c11 ? [1, 0] : [0, 1];
    } else {
        const n = Math.hypot(c01, major - c00);
        axis = [c01 / n, (major - c00) / n];
    }
    return { major, minor, axis };
};

/** The fragment shader: a Gaussian's opacity at squared distance `d2` (in standard deviations) from its centre. */
export const fragmentAlpha = (opacity: number, d2: number) => {
    const alpha = opacity * Math.exp(-0.5 * d2);
    return alpha < MIN_ALPHA ? 0 : alpha;
};

/**
 * The projection in one dimension less, for a figure seen from above: a camera at the origin looking along +z, a 2D
 * Gaussian at (x, z) with covariance [[a, b], [b, c]], and a 1-pixel-tall image of `width` pixels with focal `focal`.
 * Returns the image position and variance as the shader's Jacobian gives them (with its 1.3 x frustum clamp and the
 * dilation), or null behind the near plane.
 */
export const projectLinear = (x: number, z: number, a: number, b: number, c: number, focal: number, width: number, near = 0.01) => {
    if (z < near) {
        return null;
    }
    const limit = (1.3 * 0.5 * width) / focal;
    const tx = Math.min(Math.max(x / z, -limit), limit) * z;
    const j0 = focal / z;
    const j1 = (-focal * tx) / (z * z);
    const variance = j0 * j0 * a + 2 * j0 * j1 * b + j1 * j1 * c + DILATION;
    return { centre: (focal * x) / z + 0.5 * width, variance };
};

/** A 2D covariance [[a, b], [b, c]] with standard deviations `major` and `minor`, its major axis turned by `degrees`. */
export const covariance2D = (major: number, minor: number, degrees: number) => {
    const t = (degrees * Math.PI) / 180;
    const [cos, sin] = [Math.cos(t), Math.sin(t)];
    const [p, q] = [major * major, minor * minor];
    return { a: p * cos * cos + q * sin * sin, b: (p - q) * sin * cos, c: p * sin * sin + q * cos * cos };
};

/** Points on the `sigmas` contour of a 2D Gaussian, through its Cholesky factor. */
export const contour2D = (x: number, z: number, a: number, b: number, c: number, sigmas: number, steps = 48): [number, number][] => {
    const l00 = Math.sqrt(a);
    const l10 = b / l00;
    const l11 = Math.sqrt(Math.max(c - l10 * l10, 0));
    return Array.from({ length: steps + 1 }, (_, i) => {
        const t = (2 * Math.PI * i) / steps;
        const [u, v] = [sigmas * Math.cos(t), sigmas * Math.sin(t)];
        return [x + l00 * u, z + l10 * u + l11 * v];
    });
};

/** Seeded random numbers (mulberry32), so a figure draws the same samples on every visit. */
export const seeded = (seed: number) => {
    let t = seed >>> 0;
    return () => {
        t = (t + 0x6d2b79f5) >>> 0;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
};

/** `count` points of the 2D Gaussian, pushed through the exact pinhole projection: what the image would really hold. */
export const projectExactSamples = (x: number, z: number, a: number, b: number, c: number, focal: number, width: number, count: number, seed = 7) => {
    const random = seeded(seed);
    // Cholesky factor of [[a, b], [b, c]].
    const l00 = Math.sqrt(a);
    const l10 = b / l00;
    const l11 = Math.sqrt(Math.max(c - l10 * l10, 0));
    const out: number[] = [];
    for (let i = 0; i < count; i += 2) {
        const r = Math.sqrt(-2 * Math.log(1 - random()));
        const theta = 2 * Math.PI * random();
        for (const [u, v] of [
            [r * Math.cos(theta), r * Math.sin(theta)],
            [-r * Math.sin(theta), r * Math.cos(theta)],
        ]) {
            const px = x + l00 * u;
            const pz = z + l10 * u + l11 * v;
            if (pz > 0.01) {
                out.push((focal * px) / pz + 0.5 * width);
            }
        }
    }
    return out;
};

/**
 * SplatRenderer.sort: indices farthest first, by a counting sort on 16-bit depth keys. Depth is along the camera's
 * forward axis; anything beyond `farLimit` shares the last bucket, so one far floater cannot squeeze the scene.
 */
export const countingSortFarFirst = (depths: Float32Array, farLimit = Infinity, buckets = BUCKETS) => {
    const count = depths.length;
    let farthest = 1e-6;
    for (let i = 0; i < count; i++) {
        const d = Number.isFinite(depths[i]) ? depths[i] : 0;
        if (d > farthest) farthest = d;
    }
    farthest = Math.max(Math.min(farthest, farLimit), 1e-6);
    const keys = new Uint16Array(count);
    const histogram = new Int32Array(buckets);
    const scale = (buckets - 1) / farthest;
    for (let i = 0; i < count; i++) {
        const d = Number.isFinite(depths[i]) ? depths[i] : 0;
        const key = Math.min(Math.max(Math.floor(d * scale), 0), buckets - 1);
        keys[i] = key;
        histogram[key]++;
    }
    let offset = 0;
    for (let bucket = buckets - 1; bucket >= 0; bucket--) {
        const size = histogram[bucket];
        histogram[bucket] = offset;
        offset += size;
    }
    const order = new Uint32Array(count);
    for (let i = 0; i < count; i++) {
        order[histogram[keys[i]]++] = i;
    }
    return order;
};

export type Blob = { x: number; y: number; depth: number; sx: number; sy: number; angle: number; opacity: number; rgb: [number, number, number] };

/**
 * One pixel, as the GPU's blend leaves it: source × 1 + destination × (1 − α), with premultiplied colour, applied to
 * the blobs in the order given. Back to front, this is the "over" operator and matches the trainer's image.
 */
export const compositePixel = (blobs: Blob[], px: number, py: number, background: [number, number, number]) => {
    let [r, g, b] = background;
    for (const blob of blobs) {
        const cos = Math.cos(blob.angle);
        const sin = Math.sin(blob.angle);
        const dx = px - blob.x;
        const dy = py - blob.y;
        const u = (dx * cos + dy * sin) / blob.sx;
        const v = (-dx * sin + dy * cos) / blob.sy;
        const d2 = u * u + v * v;
        if (d2 > 9) continue; // outside the 3-sigma quad: no fragment at all
        const alpha = fragmentAlpha(blob.opacity, d2);
        if (alpha === 0) continue;
        r = blob.rgb[0] * alpha + r * (1 - alpha);
        g = blob.rgb[1] * alpha + g * (1 - alpha);
        b = blob.rgb[2] * alpha + b * (1 - alpha);
    }
    return [r, g, b] as const;
};

/** Mean and variance of a list of numbers. */
export const meanVariance = (values: number[]) => {
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
    return { mean, variance };
};
