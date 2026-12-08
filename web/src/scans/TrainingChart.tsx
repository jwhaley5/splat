import { useState } from "react";
import type { TrainingPoint } from "./types";

type Series = { title: string; unit: string; digits: number; pick: (point: TrainingPoint) => number | null | undefined };

// One measure per chart: PSNR and loss have unrelated scales, so they sit side by side rather than on two axes.
const SERIES: Series[] = [
    { title: "Held-out PSNR", unit: " dB", digits: 2, pick: (point) => point.val_psnr },
    { title: "Training loss", unit: "", digits: 4, pick: (point) => point.loss },
];

// Wide and short: the curve's shape is what matters, and it sits in one row under the figures.
const WIDTH = 480;
const HEIGHT = 120;
const PAD = { top: 12, right: 12, bottom: 24, left: 44 };

const niceTicks = (low: number, high: number, count = 4) => {
    const span = high - low || Math.abs(high) || 1;
    const raw = span / count;
    const magnitude = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
    // From the step at or below the lowest value to the step at or above the highest, so the line stays inside.
    const first = Math.floor(low / step);
    const last = Math.max(Math.ceil(high / step), first + 1);
    return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toFixed(10)));
};

const LineChart = ({ curve, series }: { curve: TrainingPoint[]; series: Series }) => {
    const points = curve
        .map((point) => ({ step: point.step, value: series.pick(point) }))
        .filter((point): point is { step: number; value: number } => typeof point.value === "number");
    const [hover, setHover] = useState<number | null>(null);

    if (points.length < 2) {
        return null;
    }
    const steps = points.map((point) => point.step);
    const values = points.map((point) => point.value);
    const yTicks = niceTicks(Math.min(...values), Math.max(...values));
    const [yLow, yHigh] = [yTicks[0], yTicks[yTicks.length - 1]];
    const [xLow, xHigh] = [Math.min(...steps), Math.max(...steps)];
    const x = (step: number) => PAD.left + ((step - xLow) / (xHigh - xLow || 1)) * (WIDTH - PAD.left - PAD.right);
    const y = (value: number) => HEIGHT - PAD.bottom - ((value - yLow) / (yHigh - yLow || 1)) * (HEIGHT - PAD.top - PAD.bottom);
    const path = points.map((point, i) => `${i ? "L" : "M"}${x(point.step).toFixed(1)},${y(point.value).toFixed(1)}`).join("");
    const active = hover === null ? null : points[hover];
    const last = points[points.length - 1];

    // The nearest point to the pointer, so the whole plot is the hit target rather than the 2 px line.
    const onMove = (event: React.PointerEvent<SVGRectElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        const step = xLow + ((event.clientX - box.left) / box.width) * (xHigh - xLow);
        let nearest = 0;
        points.forEach((point, i) => {
            if (Math.abs(point.step - step) < Math.abs(points[nearest].step - step)) {
                nearest = i;
            }
        });
        setHover(nearest);
    };

    return (
        <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">{series.title}</span>
                <span className="text-base-content/60 truncate tabular-nums">
                    {active
                        ? `Step ${active.step.toLocaleString("en-US")}: ${active.value.toFixed(series.digits)}${series.unit}`
                        : `Last: ${last.value.toFixed(series.digits)}${series.unit}`}
                </span>
            </div>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="text-base-content w-full" role="img" aria-label={`${series.title} by training step`}>
                {yTicks.map((tick) => (
                    <g key={tick}>
                        <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} stroke="currentColor" strokeOpacity={0.1} />
                        <text x={PAD.left - 6} y={y(tick)} dy="0.32em" textAnchor="end" fontSize={10} fill="currentColor" fillOpacity={0.6}>
                            {tick}
                        </text>
                    </g>
                ))}
                {[xLow, xHigh].map((step, i) => (
                    <text key={step} x={x(step)} y={HEIGHT - 6} textAnchor={i ? "end" : "start"} fontSize={10} fill="currentColor" fillOpacity={0.6}>
                        {step === 0 ? "step 0" : step.toLocaleString("en-US")}
                    </text>
                ))}
                <path d={path} fill="none" className="stroke-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {active && (
                    <>
                        <line x1={x(active.step)} x2={x(active.step)} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke="currentColor" strokeOpacity={0.3} />
                        <circle cx={x(active.step)} cy={y(active.value)} r={4} className="fill-primary stroke-base-200" strokeWidth={2} />
                    </>
                )}
                <rect
                    x={PAD.left}
                    y={PAD.top}
                    width={WIDTH - PAD.left - PAD.right}
                    height={HEIGHT - PAD.top - PAD.bottom}
                    fill="transparent"
                    onPointerMove={onMove}
                    onPointerLeave={() => setHover(null)}
                />
            </svg>
        </div>
    );
};

/** PSNR on held-out frames and training loss, every 1,000 steps, with a table view of the same numbers. */
export const TrainingChart = ({ curve }: { curve: TrainingPoint[] }) => {
    const [table, setTable] = useState(false);
    return (
        <div className="space-y-2">
            <div className="flex flex-col gap-6 md:flex-row">
                {SERIES.map((series) => (
                    <LineChart key={series.title} curve={curve} series={series} />
                ))}
            </div>
            <button className="btn btn-ghost btn-xs" onClick={() => setTable(!table)}>
                {table ? "Hide numbers" : "Show numbers"}
            </button>
            {table && (
                <div className="overflow-x-auto">
                    <table className="table-xs table tabular-nums">
                        <thead>
                            <tr>
                                <th>Step</th>
                                <th>Seconds</th>
                                <th>Gaussians</th>
                                <th>Loss</th>
                                <th>Held-out PSNR</th>
                            </tr>
                        </thead>
                        <tbody>
                            {curve.map((point) => (
                                <tr key={point.step}>
                                    <td>{point.step.toLocaleString("en-US")}</td>
                                    <td>{point.seconds ?? ""}</td>
                                    <td>{point.gaussians?.toLocaleString("en-US") ?? ""}</td>
                                    <td>{point.loss ?? ""}</td>
                                    <td>{point.val_psnr ?? ""}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};
