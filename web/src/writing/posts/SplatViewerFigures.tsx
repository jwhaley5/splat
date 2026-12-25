import { useEffect, useMemo, useRef, useState } from "react";
import { tokens } from "@/design/tokens.generated";
import { makeView } from "@/writing/Plot";
import {
    type Blob,
    compositePixel,
    contour2D,
    countingSortFarFirst,
    covariance2D,
    decodeGaussian,
    DILATION,
    projectExactSamples,
    projectLinear,
    screenEllipse,
    seeded,
    sigmoid,
    turnAboutZ,
} from "@/writing/splat";

// The post's figures. Pixels in the canvases come from the viewer's own fragment maths and blend (../splat.ts), not
// from the browser's drawing, so what they show is what the phone computes.

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
const C = tokens.colors;
const BACKGROUND = rgb(C["base-100"]);
const PALETTE: RGB[] = [rgb(C.primary), rgb(C.info), rgb(C.accent), rgb(C.secondary), rgb(C.success), rgb(C.error)];

/** Draws blobs pixel by pixel with compositePixel, in the order given. */
const BlobCanvas = ({ blobs, width, height, label, className = "" }: { blobs: Blob[]; width: number; height: number; label: string; className?: string }) => {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const context = ref.current?.getContext("2d");
        if (!context) return;
        const image = context.createImageData(width, height);
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const [r, g, b] = compositePixel(blobs, x + 0.5, y + 0.5, BACKGROUND);
                const i = (y * width + x) * 4;
                image.data[i] = r * 255;
                image.data[i + 1] = g * 255;
                image.data[i + 2] = b * 255;
                image.data[i + 3] = 255;
            }
        }
        context.putImageData(image, 0, 0);
    }, [blobs, width, height]);
    return <canvas ref={ref} width={width} height={height} role="img" aria-label={label} className={`block ${className}`} />;
};

const Slider = ({ label, value, min, max, step, onChange, shown }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; shown: string }) => (
    <label className="flex min-w-0 items-center gap-2 text-sm">
        <span className="text-base-content/70 w-28 shrink-0">{label}</span>
        <input type="range" className="range range-xs range-primary min-w-0 flex-1" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
        <span className="w-16 shrink-0 text-right font-medium tabular-nums">{shown}</span>
    </label>
);

const fixed = (x: number, digits = 2) => (Math.abs(x) < 0.5 * 10 ** -digits ? (0).toFixed(digits) : x.toFixed(digits));

// --- one Gaussian ---

const ONE_W = 280;
const ONE_H = 190;
const PIXELS_PER_UNIT = 14;

/** One Gaussian from its stored numbers to its pixels, seen straight on. */
export const OneGaussianFigure = () => {
    const [logX, setLogX] = useState(0.4);
    const [logY, setLogY] = useState(-0.6);
    const [turn, setTurn] = useState(30);
    const [logit, setLogit] = useState(2);
    const quaternion = turnAboutZ(turn);
    const decoded = decodeGaussian(logit, [logX, logY, -1], quaternion);
    // Straight on, the projection only scales by pixels per unit; the shader then adds its dilation.
    const k2 = PIXELS_PER_UNIT * PIXELS_PER_UNIT;
    const cov = decoded?.covariance;
    const ellipse = cov ? screenEllipse(k2 * cov.xx + DILATION, k2 * cov.xy, k2 * cov.yy + DILATION) : null;
    const blobs = useMemo<Blob[]>(() => {
        if (!decoded || !ellipse) return [];
        // Canvas y runs down, so the angle flips to keep the picture the right way up.
        return [{ x: ONE_W / 2, y: ONE_H / 2, depth: 1, sx: Math.sqrt(ellipse.major), sy: Math.sqrt(ellipse.minor), angle: -Math.atan2(ellipse.axis[1], ellipse.axis[0]), opacity: decoded.opacity, rgb: PALETTE[0] }];
    }, [decoded, ellipse]);
    const quad = ellipse
        ? [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
          ].map(([cx, cy]) => {
              const [a1, a2] = [ellipse.axis, [-ellipse.axis[1], ellipse.axis[0]]];
              const ex = 3 * (cx * Math.sqrt(ellipse.major) * a1[0] + cy * Math.sqrt(ellipse.minor) * a2[0]);
              const ey = 3 * (cx * Math.sqrt(ellipse.major) * a1[1] + cy * Math.sqrt(ellipse.minor) * a2[1]);
              return `${(ONE_W / 2 + ex).toFixed(1)},${(ONE_H / 2 - ey).toFixed(1)}`;
          })
        : [];
    const rows: [string, string, string][] = [
        ["opacity", fixed(logit), decoded ? `${(decoded.opacity * 100).toFixed(1)}%` : "dropped"],
        ["scale_0", fixed(logX), decoded ? `${fixed(decoded.scales[0])} units` : ""],
        ["scale_1", fixed(logY), decoded ? `${fixed(decoded.scales[1])} units` : ""],
        ["rot_0…3", quaternion.map((q) => fixed(q)).join(", "), `a ${turn}° turn`],
    ];
    return (
        <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
                <div className="border-base-300 rounded-box relative overflow-hidden border">
                    <BlobCanvas blobs={blobs} width={ONE_W} height={ONE_H} label="One Gaussian drawn by the viewer's fragment maths, with its 3-sigma quad" className="h-auto w-full" />
                    <svg viewBox={`0 0 ${ONE_W} ${ONE_H}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
                        {quad.length > 0 && <polygon points={quad.join(" ")} fill="none" className="stroke-base-content/50" strokeWidth={0.8} strokeDasharray="3 3" />}
                    </svg>
                </div>
                <p className="text-base-content/60 text-xs">The dashed box is the quad the vertex shader emits: 3 standard deviations along each axis of the ellipse. Every pixel inside it runs the fragment shader.</p>
            </div>
            <div className="min-w-0 space-y-2">
                <Slider label="scale_0 (log)" value={logX} min={-1.5} max={0.9} step={0.05} onChange={setLogX} shown={fixed(logX)} />
                <Slider label="scale_1 (log)" value={logY} min={-1.5} max={0.9} step={0.05} onChange={setLogY} shown={fixed(logY)} />
                <Slider label="Turn" value={turn} min={0} max={180} step={1} onChange={setTurn} shown={`${turn}°`} />
                <Slider label="opacity (logit)" value={logit} min={-6} max={5} step={0.1} onChange={setLogit} shown={fixed(logit, 1)} />
                <div className="overflow-x-auto">
                    <table className="table-xs table tabular-nums">
                        <thead>
                            <tr>
                                <th>In the file</th>
                                <th>Stored</th>
                                <th>Decoded</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(([name, stored, value]) => (
                                <tr key={name}>
                                    <td className="font-mono">{name}</td>
                                    <td className="font-mono">{stored}</td>
                                    <td>{value}</td>
                                </tr>
                            ))}
                            <tr>
                                <td className="font-mono">Σ (baked)</td>
                                <td colSpan={2}>{cov ? `xx ${fixed(cov.xx)}, xy ${fixed(cov.xy)}, yy ${fixed(cov.yy)}, zz ${fixed(cov.zz)}` : "No Gaussian: the viewer drops it"}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                {!decoded && <p className="text-warning text-xs">At this opacity ({(sigmoid(logit) * 100).toFixed(2)}%) the Gaussian is under 1/255, so the loader drops it before it reaches the GPU.</p>}
            </div>
        </div>
    );
};

// --- projection ---

const IMAGE_WIDTH = 640;
const FOCAL = (0.5 * IMAGE_WIDTH) / Math.tan(Math.PI / 6); // a 60° view, the viewer's field of view
const WORLD = makeView(
    [
        // Below zero for the camera and its label.
        [-3.4, -0.7],
        [3.4, 6.6],
    ],
    { origin: false, pad: 0.2 },
);
// Wide in its own units because it spans the panel: text keeps the size of the page's small print.
const CHART_W = 1100;
const CHART_H = 200;
const BINS = 80;

/** The vertex shader's linearised projection against the exact one, one dimension down. */
export const ProjectionFigure = () => {
    const [x, setX] = useState(0.6);
    const [z, setZ] = useState(3);
    const [size, setSize] = useState(0.25);
    const [stretch, setStretch] = useState(2);
    const [turn, setTurn] = useState(40);
    const { a, b, c } = covariance2D(size, size / stretch, turn);
    const linear = projectLinear(x, z, a, b, c, FOCAL, IMAGE_WIDTH);
    const samples = useMemo(() => projectExactSamples(x, z, a, b, c, FOCAL, IMAGE_WIDTH, 6000), [x, z, a, b, c]);
    const inImage = samples.filter((u) => u >= 0 && u < IMAGE_WIDTH);
    const binWidth = IMAGE_WIDTH / BINS;
    const histogram = Array.from({ length: BINS }, () => 0);
    for (const u of inImage) histogram[Math.floor(u / binWidth)]++;
    const density = histogram.map((count) => count / (samples.length * binWidth));
    const curve = linear
        ? Array.from({ length: 161 }, (_, i) => {
              const u = (IMAGE_WIDTH * i) / 160;
              return [u, Math.exp((-0.5 * (u - linear.centre) ** 2) / linear.variance) / Math.sqrt(2 * Math.PI * linear.variance)] as const;
          })
        : [];
    const top = Math.max(1e-9, ...density, ...curve.map(([, d]) => d));
    const cx = (u: number) => (u / IMAGE_WIDTH) * CHART_W;
    const cy = (d: number) => CHART_H - 18 - (d / top) * (CHART_H - 30);
    const exactSigma = (() => {
        if (inImage.length < 50) return null;
        const mean = inImage.reduce((s, u) => s + u, 0) / inImage.length;
        return Math.sqrt(inImage.reduce((s, u) => s + (u - mean) ** 2, 0) / inImage.length);
    })();
    const linearSigma = linear ? Math.sqrt(linear.variance) : null;
    const far = 6.6;
    const edge = far * Math.tan(Math.PI / 6);
    const ring = (sigmas: number) =>
        contour2D(x, z, a, b, c, sigmas)
            .map(([px, pz]) => `${WORLD.x(px).toFixed(1)},${WORLD.y(pz).toFixed(1)}`)
            .join(" ");
    return (
        <div className="space-y-3">
            <div className="grid gap-4 lg:grid-cols-2">
                <svg viewBox="0 0 560 380" role="img" aria-label="Seen from above: the camera, its 60 degree view and a Gaussian in front of it" className="bg-base-100 border-base-300 rounded-box block h-auto w-full border">
                    <line x1={WORLD.x(0)} y1={WORLD.y(0)} x2={WORLD.x(-edge)} y2={WORLD.y(far)} className="stroke-base-content/30" strokeDasharray="4 4" />
                    <line x1={WORLD.x(0)} y1={WORLD.y(0)} x2={WORLD.x(edge)} y2={WORLD.y(far)} className="stroke-base-content/30" strokeDasharray="4 4" />
                    {[1, 2, 3, 4, 5, 6].map((d) => (
                        <text key={d} x={WORLD.x(-edge * (d / far)) - 6} y={WORLD.y(d)} textAnchor="end" fontSize={10} className="fill-base-content/40" dy="0.32em">
                            {d}
                        </text>
                    ))}
                    <polygon points={`${WORLD.x(0)},${WORLD.y(0)} ${WORLD.x(-0.18)},${WORLD.y(-0.22)} ${WORLD.x(0.18)},${WORLD.y(-0.22)}`} className="fill-base-content/70" />
                    <polyline points={ring(3)} fill="none" className="stroke-primary" strokeOpacity={0.35} strokeDasharray="3 3" />
                    <polyline points={ring(1)} className="fill-primary stroke-primary" fillOpacity={0.35} />
                    <text x={WORLD.x(0)} y={WORLD.y(-0.22) + 14} textAnchor="middle" fontSize={11} className="fill-base-content/60">
                        camera, looking up the page
                    </text>
                </svg>
                <div className="min-w-0 space-y-2">
                    <Slider label="Distance" value={z} min={0.3} max={6} step={0.05} onChange={setZ} shown={`${fixed(z)} m`} />
                    <Slider label="Sideways" value={x} min={-3} max={3} step={0.05} onChange={setX} shown={`${fixed(x)} m`} />
                    <Slider label="Size (σ)" value={size} min={0.02} max={1} step={0.01} onChange={setSize} shown={`${fixed(size)} m`} />
                    <Slider label="Stretch" value={stretch} min={1} max={6} step={0.1} onChange={setStretch} shown={`${fixed(stretch, 1)}×`} />
                    <Slider label="Turn" value={turn} min={0} max={180} step={1} onChange={setTurn} shown={`${turn}°`} />
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm tabular-nums">
                        <dt className="text-base-content/60">Width on screen, linear</dt>
                        <dd className="font-medium">{linearSigma === null ? "Behind the near plane" : `σ ${linearSigma.toFixed(1)} px`}</dd>
                        <dt className="text-base-content/60">Width on screen, exact</dt>
                        <dd className="font-medium">{exactSigma === null ? <span className="text-base-content/40">Mostly off the image</span> : `σ ${exactSigma.toFixed(1)} px`}</dd>
                        <dt className="text-base-content/60">Difference</dt>
                        <dd className="font-medium">
                            {linearSigma !== null && exactSigma !== null ? `${(((linearSigma - exactSigma) / exactSigma) * 100).toFixed(0)}%` : <span className="text-base-content/40">Not comparable</span>}
                        </dd>
                    </dl>
                </div>
            </div>
            <div>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">The Gaussian on a 640-pixel image line</span>
                    <span className="text-base-content/60 text-xs">
                        <span className="text-primary">line</span>: the shader's linear projection · <span className="text-base-content/70">bars</span>: 6,000 points projected exactly
                    </span>
                </div>
                <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} role="img" aria-label="Projected density on the image: exact samples as bars, the shader's Gaussian as a line" className="text-base-content block h-auto w-full">
                    {density.map((d, i) => (
                        <rect key={i} x={cx(i * binWidth) + 0.5} y={cy(d)} width={Math.max(0, cx(binWidth) - 1)} height={CHART_H - 18 - cy(d)} className="fill-base-content/20" />
                    ))}
                    {curve.length > 0 && <polyline points={curve.map(([u, d]) => `${cx(u).toFixed(1)},${cy(d).toFixed(1)}`).join(" ")} fill="none" className="stroke-primary" strokeWidth={2} />}
                    <line x1={0} x2={CHART_W} y1={CHART_H - 18} y2={CHART_H - 18} className="stroke-base-content/30" />
                    {[0, 160, 320, 480, 640].map((u) => (
                        <text key={u} x={Math.min(Math.max(cx(u), 18), CHART_W - 18)} y={CHART_H - 4} textAnchor="middle" fontSize={12} className="fill-base-content/50">
                            {u} px
                        </text>
                    ))}
                </svg>
            </div>
        </div>
    );
};

// --- order ---

const ORDER_W = 300;
const ORDER_H = 170;
type Mode = "back" | "front" | "file";
const MODES: { value: Mode; label: string }[] = [
    { value: "back", label: "Back to front (the viewer)" },
    { value: "front", label: "Front to back, same blend" },
    { value: "file", label: "File order, unsorted" },
];

/** Five Gaussians in a row of depths, with the amber one's depth on a slider. */
export const OrderFigure = () => {
    const [amber, setAmber] = useState(1.5);
    const [mode, setMode] = useState<Mode>("back");
    const scene = useMemo<Blob[]>(
        () => [
            { x: 120, y: 86, depth: amber, sx: 34, sy: 20, angle: 0.3, opacity: 0.92, rgb: PALETTE[0] },
            { x: 165, y: 70, depth: 2, sx: 40, sy: 22, angle: -0.5, opacity: 0.9, rgb: PALETTE[1] },
            { x: 150, y: 110, depth: 3, sx: 46, sy: 18, angle: 0.1, opacity: 0.88, rgb: PALETTE[2] },
            { x: 100, y: 64, depth: 4, sx: 30, sy: 26, angle: 0.8, opacity: 0.9, rgb: PALETTE[3] },
            { x: 195, y: 100, depth: 5, sx: 44, sy: 30, angle: -0.2, opacity: 0.95, rgb: PALETTE[4] },
        ],
        [amber],
    );
    const ordered = useMemo(() => {
        if (mode === "file") return scene;
        const copy = [...scene];
        copy.sort((p, q) => (mode === "back" ? q.depth - p.depth : p.depth - q.depth));
        return copy;
    }, [scene, mode]);
    const nearer = scene.slice(1).filter((blob) => blob.depth > amber).length;
    return (
        <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <div className="border-base-300 rounded-box overflow-hidden border">
                <BlobCanvas blobs={ordered} width={ORDER_W} height={ORDER_H} label="Five overlapping Gaussians blended in the chosen order" className="h-auto w-full" />
            </div>
            <div className="min-w-0 space-y-3">
                <div className="join join-vertical w-full">
                    {MODES.map((m) => (
                        <button
                            key={m.value}
                            className={`btn btn-sm join-item justify-start ${mode === m.value ? "btn-soft btn-primary" : "btn-outline border-base-content/20"}`}
                            onClick={() => setMode(m.value)}
                            aria-pressed={mode === m.value}
                        >
                            {m.label}
                        </button>
                    ))}
                </div>
                <Slider label="Amber's depth" value={amber} min={1} max={6} step={0.1} onChange={setAmber} shown={`${fixed(amber, 1)} m`} />
                <p className="text-base-content/70 text-sm">
                    The others sit at 2, 3, 4 and 5 m; amber is in front of {nearer} of them.{" "}
                    {mode === "back"
                        ? "Drawn farthest first, each Gaussian covers what is behind it: the picture is right at any depth."
                        : mode === "front"
                          ? "The same blend, nearest first: whatever is drawn last wins, so the farthest Gaussian covers the nearest."
                          : "In the file's order the picture ignores depth entirely: moving amber changes nothing."}
                </p>
            </div>
        </div>
    );
};

// --- sort timing ---

const BEDROOM_GAUSSIANS = 515_394;

/** Times the viewer's counting sort against a comparison sort, in the reader's own browser. */
export const SortTimer = () => {
    const [result, setResult] = useState<{ counting: number; comparison: number } | null>(null);
    const [running, setRunning] = useState(false);
    const run = () => {
        setRunning(true);
        // Let the button show its busy state before the main thread is taken.
        window.setTimeout(() => {
            const random = seeded(11);
            const depths = Float32Array.from({ length: BEDROOM_GAUSSIANS }, () => random() * 8);
            let start = performance.now();
            countingSortFarFirst(depths);
            const counting = performance.now() - start;
            const indices = Array.from({ length: BEDROOM_GAUSSIANS }, (_, i) => i);
            start = performance.now();
            indices.sort((p, q) => depths[q] - depths[p]);
            const comparison = performance.now() - start;
            setResult({ counting, comparison });
            setRunning(false);
        }, 30);
    };
    return (
        <div className="bg-base-100 border-base-300 rounded-box space-y-2 border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-base-content/60 text-xs font-semibold tracking-wide uppercase">Sort 515,394 depths in this browser</span>
                <button className="btn btn-sm btn-outline" onClick={run} disabled={running}>
                    {running ? "Sorting…" : result ? "Run again" : "Run"}
                </button>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
                <dt className="text-base-content/60">Counting sort, 65,536 buckets</dt>
                <dd className="font-medium">{result ? `${result.counting.toFixed(0)} ms` : <span className="text-base-content/40">Not run yet</span>}</dd>
                <dt className="text-base-content/60">Comparison sort (Array.sort)</dt>
                <dd className="font-medium">{result ? `${result.comparison.toFixed(0)} ms` : <span className="text-base-content/40">Not run yet</span>}</dd>
            </dl>
            <p className="text-base-content/60 text-xs">
                Random depths across 8 m, one JavaScript thread. The phone runs the same algorithm in compiled Swift on a background queue, so these are not the phone's times; the ratio is
                the point.
            </p>
        </div>
    );
};

// --- cover ---

const COVER_W = 420;
const COVER_H = 180;

/** Sixty made-up Gaussians drawn by the post's own fragment maths, farthest first. */
export const SplatViewerCover = () => {
    const blobs = useMemo<Blob[]>(() => {
        const random = seeded(5);
        const list = Array.from({ length: 60 }, (_, i) => ({
            x: random() * COVER_W,
            y: COVER_H * (0.2 + 0.6 * random()),
            depth: random() * 10,
            sx: 10 + random() * 40,
            sy: 6 + random() * 16,
            angle: random() * Math.PI,
            opacity: 0.5 + random() * 0.45,
            rgb: PALETTE[i % PALETTE.length],
        }));
        return list.sort((p, q) => q.depth - p.depth);
    }, []);
    return <BlobCanvas blobs={blobs} width={COVER_W} height={COVER_H} label="Overlapping Gaussians blended back to front" className="bg-base-300 h-full w-full object-cover" />;
};
