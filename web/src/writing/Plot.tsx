import type { Vec } from "./umeyama";
import { STROKES } from "./umeyama";

// Small SVG drawing kit for the /learn pages. Colours are daisyUI theme colours, so the plots follow the Ember scheme:
// the pattern X is info, the target Y is primary, misses are error, the best answer is success.

export const W = 560;
export const H = 380;

export type Tone = "x" | "y" | "miss" | "best" | "muted";

const STROKE: Record<Tone, string> = { x: "stroke-info", y: "stroke-primary", miss: "stroke-error", best: "stroke-success", muted: "stroke-base-content/40" };
const FILL: Record<Tone, string> = { x: "fill-info", y: "fill-primary", miss: "fill-error", best: "fill-success", muted: "fill-base-content/40" };
const TEXT: Record<Tone, string> = { x: "fill-info", y: "fill-primary", miss: "fill-error", best: "fill-success", muted: "fill-base-content/60" };

export type View = { x: (v: number) => number; y: (v: number) => number; x0: number; x1: number; y0: number; y1: number };

/** A square-pixel view that fits `points` (and the origin when asked) with `pad` units of margin. */
export const makeView = (points: Vec[], { origin = true, pad = 1 }: { origin?: boolean; pad?: number } = {}): View => {
    const xs = points.map((p) => p[0]).concat(origin ? [0] : []);
    const ys = points.map((p) => p[1]).concat(origin ? [0] : []);
    const [x0, x1, y0, y1] = [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...ys) - pad, Math.max(...ys) + pad];
    const k = Math.min(W / (x1 - x0), H / (y1 - y0));
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    return { x: (v) => W / 2 + (v - cx) * k, y: (v) => H / 2 - (v - cy) * k, x0: cx - W / 2 / k, x1: cx + W / 2 / k, y0: cy - H / 2 / k, y1: cy + H / 2 / k };
};

/** A square view of radius `r` around the origin. */
export const boxView = (r: number, pad = 0.8) => makeView([[-r, -r], [r, r]], { pad });

const niceStep = (span: number) => {
    const raw = span / 8;
    const p = 10 ** Math.floor(Math.log10(raw));
    const m = raw / p;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
};

export const Figure = ({ children, label }: { children: React.ReactNode; label: string }) => (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="bg-base-100 border-base-300 rounded-box block h-auto w-full border">
        {children}
    </svg>
);

export const Grid = ({ v }: { v: View }) => {
    const step = niceStep(v.x1 - v.x0);
    const lines: React.ReactNode[] = [];
    for (let k = Math.ceil(v.x0 / step); k <= Math.floor(v.x1 / step); k++) {
        const axis = k === 0;
        lines.push(<line key={`x${k}`} x1={v.x(k * step)} x2={v.x(k * step)} y1={0} y2={H} className={axis ? "stroke-base-content/40" : "stroke-base-content/10"} strokeWidth={axis ? 1.5 : 1} />);
    }
    for (let k = Math.ceil(v.y0 / step); k <= Math.floor(v.y1 / step); k++) {
        const axis = k === 0;
        lines.push(<line key={`y${k}`} x1={0} x2={W} y1={v.y(k * step)} y2={v.y(k * step)} className={axis ? "stroke-base-content/40" : "stroke-base-content/10"} strokeWidth={axis ? 1.5 : 1} />);
    }
    return <g>{lines}</g>;
};

/** The F pattern as strokes and dots; point 1 is drawn bigger so matches can be told apart. */
export const Cloud = ({ v, points, tone, hollow = false }: { v: View; points: Vec[]; tone: Tone; hollow?: boolean }) => (
    <g>
        {STROKES.map((stroke, i) => (
            <polyline
                key={i}
                points={stroke.map((j) => `${v.x(points[j][0])},${v.y(points[j][1])}`).join(" ")}
                fill="none"
                className={STROKE[tone]}
                strokeWidth={2.5}
                strokeOpacity={hollow ? 0.9 : 0.55}
                strokeDasharray={hollow ? "6 5" : undefined}
            />
        ))}
        {points.map((p, i) => (
            <circle
                key={i}
                cx={v.x(p[0])}
                cy={v.y(p[1])}
                r={i === 0 ? 7.5 : 5}
                className={hollow ? `${STROKE[tone]} fill-none` : FILL[tone]}
                strokeWidth={hollow ? 2.2 : 0}
            />
        ))}
    </g>
);

/** Lines from each point of `a` to its match in `b`. */
export const Misses = ({ v, a, b }: { v: View; a: Vec[]; b: Vec[] }) => (
    <g>
        {a.map((p, i) => (
            <line key={i} x1={v.x(p[0])} y1={v.y(p[1])} x2={v.x(b[i][0])} y2={v.y(b[i][1])} className="stroke-error" strokeWidth={1.6} strokeOpacity={0.85} />
        ))}
    </g>
);

/** A + at a cloud's centre. */
export const Centre = ({ v, p, tone }: { v: View; p: Vec; tone: Tone }) => {
    const [x, y] = [v.x(p[0]), v.y(p[1])];
    return <path d={`M${x - 10} ${y}H${x + 10}M${x} ${y - 10}V${y + 10}`} className={STROKE[tone]} strokeWidth={3} fill="none" />;
};

export const Legend = ({ items }: { items: { tone: Tone; label: string; hollow?: boolean }[] }) => (
    <g>
        {items.map((item, i) => (
            <g key={item.label} transform={`translate(16 ${20 + i * 20})`}>
                <circle r={5} className={item.hollow ? `${STROKE[item.tone]} fill-none` : FILL[item.tone]} strokeWidth={item.hollow ? 2.2 : 0} />
                <text x={12} y={4} fontSize={13} fontWeight={600} className={TEXT[item.tone]}>
                    {item.label}
                </text>
            </g>
        ))}
    </g>
);

export type Mark = { at: number; tone: Tone; label?: string };

/** A function curve with marked points: the error bowl in step 2 and the parabola in step 5. */
export const Curve = ({
    fn,
    x0,
    x1,
    xTicks,
    xFormat = (t) => String(t),
    xLabel,
    yLabel,
    marks,
}: {
    fn: (x: number) => number;
    x0: number;
    x1: number;
    xTicks: number[];
    xFormat?: (t: number) => string;
    xLabel: string;
    yLabel: string;
    marks: Mark[];
}) => {
    const [L, R, T, B] = [52, 16, 20, 42];
    let top = 0;
    for (let i = 0; i <= 120; i++) top = Math.max(top, fn(x0 + ((x1 - x0) * i) / 120));
    const [y0, y1] = [-top * 0.08, top * 1.05];
    const X = (x: number) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
    const Y = (y: number) => H - B - ((y - y0) / (y1 - y0)) * (H - B - T);
    const path = Array.from({ length: 241 }, (_, i) => {
        const x = x0 + ((x1 - x0) * i) / 240;
        return `${i ? "L" : "M"}${X(x).toFixed(1)} ${Y(fn(x)).toFixed(1)}`;
    }).join("");
    return (
        <Figure label={`${yLabel} against ${xLabel}`}>
            {xTicks.map((t) => (
                <g key={t}>
                    <line x1={X(t)} x2={X(t)} y1={T} y2={H - B} className="stroke-base-content/10" />
                    <text x={X(t)} y={H - B + 16} textAnchor="middle" fontSize={11} className="fill-base-content/60">
                        {xFormat(t)}
                    </text>
                </g>
            ))}
            <line x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} className="stroke-base-content/40" strokeWidth={1.5} />
            <line x1={L} x2={L} y1={T} y2={H - B} className="stroke-base-content/40" strokeWidth={1.5} />
            <path d={path} fill="none" className="stroke-base-content" strokeWidth={2.5} />
            {marks.map((m) => {
                const [cx, cy] = [X(m.at), Y(fn(m.at))];
                const anchor = cx > W - 110 ? "end" : cx < L + 80 ? "start" : "middle";
                return (
                    <g key={m.tone}>
                        <line x1={cx} x2={cx} y1={cy} y2={H - B} className={STROKE[m.tone]} strokeDasharray="4 4" strokeWidth={1.5} />
                        <circle cx={cx} cy={cy} r={7} className={FILL[m.tone]} />
                        {m.label && (
                            <text x={cx} y={Math.max(14, Math.min(H - B - 6, cy + (m.tone === "best" ? 26 : -14)))} textAnchor={anchor} fontSize={13} fontWeight={600} className={TEXT[m.tone]}>
                                {m.label}
                            </text>
                        )}
                    </g>
                );
            })}
            <text x={(L + W - R) / 2} y={H - 8} textAnchor="middle" fontSize={11} className="fill-base-content/60">
                {xLabel}
            </text>
            <text transform={`translate(14 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={11} className="fill-base-content/60">
                {yLabel}
            </text>
        </Figure>
    );
};
