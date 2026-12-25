import { useState } from "react";
import { Panel, StatTile } from "@/ui/parts";
import bedroom from "@/writing/data/umeyama-bedroom.json";
import { Figure, Grid, H, makeView, W } from "@/writing/Plot";
import type { Vec } from "@/writing/umeyama";

// Real camera paths from the bedroom scan (1000000000000-3e112c8b), written by splat/scripts/writing_paths.py from the
// pipeline's saved model and ARKit poses. Positions only, in metres; up is -y, so the floor is the x-z plane.

type Frame = { t: number; colmap: number[]; arkit: number[]; missM: number; kept: boolean };

const frames = bedroom.frames as Frame[];
const floor = (p: number[]): Vec => [p[0], p[2]];
const path = bedroom.arkitPath.map(floor);
const rms = bedroom.refit.rmseM;

const line = (v: ReturnType<typeof makeView>, points: Vec[]) => points.map((p) => `${v.x(p[0]).toFixed(1)},${v.y(p[1]).toFixed(1)}`).join(" ");

/** The walk seen from above: ARKit's path, COLMAP's cameras after the fit, and each frame's miss, magnified. */
const FloorPlanFigure = () => {
    const [magnify, setMagnify] = useState(10);
    const v = makeView([...path, ...frames.map((f) => floor(f.colmap))], { origin: false, pad: 0.7 });
    const metre = v.x(1) - v.x(0);
    return (
        <div className="space-y-2">
            <Figure label="The bedroom walk from above: ARKit's path with COLMAP's cameras after the fit">
                <Grid v={v} />
                <polyline points={line(v, path)} fill="none" className="stroke-primary" strokeOpacity={0.55} strokeWidth={2} strokeLinejoin="round" />
                {frames.map((f, i) => {
                    const a = floor(f.arkit);
                    const c = floor(f.colmap);
                    const end: Vec = [a[0] + (c[0] - a[0]) * magnify, a[1] + (c[1] - a[1]) * magnify];
                    return (
                        <g key={i}>
                            <line x1={v.x(a[0])} y1={v.y(a[1])} x2={v.x(end[0])} y2={v.y(end[1])} className={f.kept ? "stroke-info" : "stroke-error"} strokeOpacity={0.7} strokeWidth={1.2} />
                            <circle cx={v.x(end[0])} cy={v.y(end[1])} r={f.kept ? 2.6 : 3.4} className={f.kept ? "fill-info" : "fill-none stroke-error"} strokeWidth={1.4} />
                        </g>
                    );
                })}
                {/* A one-metre scale bar, so the room's size reads at a glance. */}
                <g transform={`translate(${W - 24 - metre} ${H - 22})`}>
                    <line x1={0} x2={metre} y1={0} y2={0} className="stroke-base-content" strokeWidth={2} />
                    <text x={metre / 2} y={-6} textAnchor="middle" fontSize={11} className="fill-base-content/70">
                        1 m
                    </text>
                </g>
                <g transform="translate(16 20)" fontSize={12} fontWeight={600}>
                    <line x1={-4} x2={8} y1={0} y2={0} className="stroke-primary" strokeWidth={2} />
                    <text x={14} y={4} className="fill-primary">
                        ARKit's path (metres)
                    </text>
                    <circle cx={2} cy={20} r={3} className="fill-info" />
                    <text x={14} y={24} className="fill-info">
                        COLMAP camera, kept
                    </text>
                    <circle cx={2} cy={40} r={3.4} className="fill-none stroke-error" strokeWidth={1.4} />
                    <text x={14} y={44} className="fill-error">
                        dropped as an outlier
                    </text>
                </g>
            </Figure>
            <label className="flex items-center gap-3 text-sm">
                <span className="text-base-content/70 shrink-0">Magnify misses</span>
                <input type="range" className="range range-xs range-info min-w-0 flex-1" min={1} max={25} step={1} value={magnify} onChange={(e) => setMagnify(Number(e.target.value))} />
                <span className="w-10 shrink-0 text-right font-medium tabular-nums">×{magnify}</span>
            </label>
        </div>
    );
};

/** Each frame's miss in centimetres, in recording order, kept against dropped. */
const MissFigure = () => {
    const [L, R, T, B] = [44, 14, 16, 34];
    const top = Math.max(...frames.map((f) => f.missM)) * 100 * 1.08;
    const last = frames[frames.length - 1].t;
    const X = (t: number) => L + (t / last) * (W - L - R);
    const Y = (cm: number) => H - B - (cm / top) * (H - B - T);
    const ticks = [0, 5, 10, 15, 20].filter((t) => t <= top);
    return (
        <Figure label="Each frame's miss in centimetres through the recording">
            {ticks.map((t) => (
                <g key={t}>
                    <line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} className={t === 0 ? "stroke-base-content/40" : "stroke-base-content/10"} />
                    <text x={L - 6} y={Y(t) + 4} textAnchor="end" fontSize={11} className="fill-base-content/60">
                        {t}
                    </text>
                </g>
            ))}
            <line x1={L} x2={W - R} y1={Y(rms * 100)} y2={Y(rms * 100)} className="stroke-success" strokeDasharray="5 4" strokeWidth={1.5} />
            <g transform={`translate(${L + 10} ${T + 10})`} fontSize={12} fontWeight={600}>
                <line x1={0} x2={16} y1={0} y2={0} className="stroke-success" strokeDasharray="5 4" strokeWidth={1.5} />
                <text x={22} y={4} className="fill-success">
                    {(rms * 100).toFixed(1)} cm RMS over kept frames
                </text>
                <circle cx={8} cy={20} r={2.6} className="fill-info" />
                <text x={22} y={24} className="fill-info">
                    kept
                </text>
                <circle cx={8} cy={40} r={3.4} className="fill-none stroke-error" strokeWidth={1.4} />
                <text x={22} y={44} className="fill-error">
                    dropped
                </text>
            </g>
            {frames.map((f, i) => (
                <circle key={i} cx={X(f.t)} cy={Y(f.missM * 100)} r={f.kept ? 2.6 : 3.4} className={f.kept ? "fill-info" : "fill-none stroke-error"} strokeWidth={1.4} />
            ))}
            <text x={(L + W - R) / 2} y={H - 8} textAnchor="middle" fontSize={11} className="fill-base-content/60">
                seconds into the recording (0 to {Math.round(last)})
            </text>
            <text transform={`translate(13 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={11} className="fill-base-content/60">
                miss (cm)
            </text>
        </Figure>
    );
};

const kept = frames.filter((f) => f.kept);
const dropped = frames.filter((f) => !f.kept);
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** The fit on a real scan: what the steps above do to the bedroom's two camera paths. */
export const RealScanPanel = () => (
    <Panel title="On a real scan">
        <h2 className="-mt-1 text-lg font-semibold">The bedroom, after the fit</h2>
        <p className="max-w-3xl text-sm">
            This is the bedroom scan's walk from above, in metres. The amber line is where ARKit says the phone went; each dot is where COLMAP placed a frame's camera, after the fit
            above. Each frame is paired with ARKit's position at the same moment, and the line between them is that frame's miss, magnified so a few centimetres show at room scale.
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
            <FloorPlanFigure />
            <MissFigure />
        </div>
        <p className="max-w-3xl text-sm">
            The dropped frames are not scattered at random. They come in three runs: 1:27 to 1:56 (15 frames, up to 10.5 cm), 4:05 to 4:40 (13 frames, up to 11.6 cm) and 5:30 to
            6:03 (21 frames, up to 20.3 cm), stretches where the two paths had drifted apart and the gap grew the longer it went. That is the case the refit is for: one plain
            least-squares fit would have bent the whole room to split the difference with those runs.
        </p>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <StatTile fact={{ label: "Frames paired", value: String(frames.length), note: "Placed by COLMAP and inside ARKit's recording." }} />
            <StatTile fact={{ label: "Kept", value: `${kept.length}, median miss ${(median(kept.map((f) => f.missM)) * 100).toFixed(1)} cm`, note: "The fit uses only these." }} />
            <StatTile
                fact={{
                    label: "Dropped",
                    value: `${dropped.length}, ${(Math.min(...dropped.map((f) => f.missM)) * 100).toFixed(1)} to ${(Math.max(...dropped.map((f) => f.missM)) * 100).toFixed(1)} cm`,
                    note: "Missed by more than 2.5 times the median in the last refit round.",
                }}
            />
            <StatTile fact={{ label: "Leftover miss", value: `${(rms * 100).toFixed(1)} cm RMS`, note: "What the scan's page shows as its ARKit alignment." }} />
        </div>
        <p className="text-base-content/60 text-xs">
            The saved model is stored after the fit, so these are the final positions; COLMAP's original orientation and units are not kept, which is why the "before" above uses a made-up
            F. Frame times were recovered by finding each of the job's 240 frames among the video's 2,331 candidates by its pixels. Positions only: no pictures of the room are used.
        </p>
    </Panel>
);

/** The post's cover: the same walk, drawn without axes. */
export const UmeyamaCover = () => {
    const v = makeView([...path, ...frames.map((f) => floor(f.colmap))], { origin: false, pad: 0.15 });
    return (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="The bedroom scan's camera paths from above" className="bg-base-300 block h-full w-full">
            <polyline points={line(v, path)} fill="none" className="stroke-primary" strokeOpacity={0.85} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            {frames.map((f, i) => {
                const c = floor(f.colmap);
                return <circle key={i} cx={v.x(c[0])} cy={v.y(c[1])} r={2.4} className={f.kept ? "fill-info" : "fill-error"} fillOpacity={0.9} />;
            })}
        </svg>
    );
};
