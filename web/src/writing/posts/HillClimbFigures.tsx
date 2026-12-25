import { useState } from "react";
import run from "@/writing/data/hillclimb-smoke-1.json";
import { bestTrial, formatValue, type Knob, runningBest, type Trial } from "@/writing/hillclimb";

// The post's figures, drawn from the run's export (data/hillclimb-smoke-1.json): every trial the job scored and the two
// full-length confirmation runs. Numbers only; no frame or render of the room.

export const TRIALS = run.state.climber.trials as Trial[];
export const KNOBS = run.state.knobs as Knob[];
export const BEST = run.result.best as Record<string, number | boolean>;
export const CONFIRM = {
    baseline: run.result.confirm_baseline,
    best: run.result.confirm_best,
};
export const RUN = run;

const BEST_SO_FAR = runningBest(TRIALS);
const WINNER = bestTrial(TRIALS)!;
const PASS_TWO = TRIALS.find((trial) => trial.pass === 2)?.n ?? null;

export const arrow = (label: string) => label.replace("->", "→");
const fixed = (value: number | undefined, digits: number) => (value === undefined ? "Not recorded" : value.toFixed(digits));

/** Ticks on whole multiples of `step` that cover low..high, so the line never leaves the plot. */
const ticks = (low: number, high: number, step: number) => {
    const out: number[] = [];
    for (let k = Math.floor(low / step); k <= Math.ceil(high / step); k++) out.push(Number((k * step).toFixed(6)));
    return out;
};

const Swatch = ({ kind }: { kind: "kept" | "tried" | "best" | "defaults" }) => {
    if (kind === "best" || kind === "defaults")
        return (
            <svg width="18" height="10" aria-hidden="true" className="shrink-0">
                <line x1="1" x2="17" y1="5" y2="5" strokeWidth="2" strokeLinecap="round" className={kind === "best" ? "stroke-primary" : "stroke-info"} />
            </svg>
        );
    return (
        <svg width="12" height="12" aria-hidden="true" className="shrink-0">
            <circle cx="6" cy="6" r={kind === "kept" ? 5 : 4} className={kind === "kept" ? "fill-primary" : "fill-base-content/40"} />
        </svg>
    );
};

const LegendRow = ({ items }: { items: { kind: "kept" | "tried" | "best" | "defaults"; label: string }[] }) => (
    <div className="text-base-content/70 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {items.map((item) => (
            <span key={item.label} className="flex items-center gap-1.5">
                <Swatch kind={item.kind} />
                {item.label}
            </span>
        ))}
    </div>
);

// --- score against trial ---

const SW = 720;
const SH = 280;
const [SL, SR, ST, SB] = [44, 14, 14, 34];

/** Every trial's score in order, the best so far as a step line, with a crosshair readout and a table view. */
export const ScoreRunFigure = () => {
    const scored = TRIALS.filter((trial) => trial.score !== null);
    const yTicks = ticks(Math.min(...scored.map((t) => t.score!)), Math.max(...scored.map((t) => t.score!)), 1);
    const [y0, y1] = [yTicks[0], yTicks[yTicks.length - 1]];
    const last = TRIALS.length - 1;
    const X = (n: number) => SL + (n / last) * (SW - SL - SR);
    const Y = (score: number) => SH - SB - ((score - y0) / (y1 - y0)) * (SH - SB - ST);
    const [hover, setHover] = useState<number | null>(null);
    const shown = TRIALS[hover ?? WINNER.n];
    const steps = BEST_SO_FAR.map((score, i) => `${i ? `H${X(i).toFixed(1)}` : `M${X(0).toFixed(1)}`} V${Y(score).toFixed(1)}`).join(" ");

    const onMove = (event: React.PointerEvent<SVGRectElement>) => {
        const box = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
        const x = ((event.clientX - box.left) / box.width) * SW;
        setHover(Math.max(0, Math.min(last, Math.round(((x - SL) / (SW - SL - SR)) * last))));
    };

    return (
        <div className="min-w-0 space-y-2">
            <LegendRow
                items={[
                    { kind: "kept", label: "Kept: beat the best by more than 0.05" },
                    { kind: "tried", label: "Tried, not kept" },
                    { kind: "best", label: "Best so far" },
                ]}
            />
            {/* Readable minimum width: on a phone the chart scrolls inside its panel, never the page. */}
            <div className="overflow-x-auto">
                <svg
                    viewBox={`0 0 ${SW} ${SH}`}
                    role="img"
                    aria-label="Score of each of the 38 trials, with the best so far rising from 25.96 to 30.06"
                    className="bg-base-100 border-base-300 rounded-box block h-auto w-full min-w-[600px] touch-none border"
                >
                    {yTicks.map((t) => (
                        <g key={t}>
                            <line x1={SL} x2={SW - SR} y1={Y(t)} y2={Y(t)} className="stroke-base-content/10" />
                            <text x={SL - 8} y={Y(t) + 4} textAnchor="end" fontSize={11} className="fill-base-content/60 tabular-nums">
                                {t}
                            </text>
                        </g>
                    ))}
                    {ticks(0, last, 5)
                        .filter((t) => t <= last)
                        .map((t) => (
                            <text key={t} x={X(t)} y={SH - SB + 16} textAnchor="middle" fontSize={11} className="fill-base-content/60 tabular-nums">
                                {t}
                            </text>
                        ))}
                    <text x={(SL + SW - SR) / 2} y={SH - 4} textAnchor="middle" fontSize={11} className="fill-base-content/60">
                        Trial
                    </text>
                    {PASS_TWO !== null && (
                        <g>
                            <line x1={X(PASS_TWO - 0.5)} x2={X(PASS_TWO - 0.5)} y1={ST} y2={SH - SB} className="stroke-base-content/40" strokeDasharray="4 4" />
                            <text x={X(PASS_TWO - 0.5) + 6} y={ST + 12} fontSize={11} className="fill-base-content/60">
                                pass 2
                            </text>
                        </g>
                    )}
                    <path d={steps} fill="none" className="stroke-primary" strokeWidth={2} strokeLinejoin="round" />
                    {hover !== null && <line x1={X(hover)} x2={X(hover)} y1={ST} y2={SH - SB} className="stroke-base-content/40" />}
                    {TRIALS.map((trial) =>
                        trial.score === null ? null : (
                            <circle
                                key={trial.n}
                                cx={X(trial.n)}
                                cy={Y(trial.score)}
                                r={trial.accepted ? 5 : 4}
                                className={`${trial.accepted ? "fill-primary" : "fill-base-content/40"} stroke-base-100`}
                                strokeWidth={2}
                            />
                        ),
                    )}
                    <rect x={SL} y={ST} width={SW - SL - SR} height={SH - SB - ST} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
                </svg>
            </div>
            {/* A fixed two-line slot, so the readout changing length never moves the chart. */}
            <div className="bg-base-200 rounded-box min-h-14 px-3 py-2 text-sm tabular-nums" aria-live="polite">
                <div className="truncate font-medium">
                    Trial {shown.n}: {arrow(shown.label)}
                    {shown.accepted ? <span className="text-base-content/60 font-normal"> (kept)</span> : null}
                </div>
                <div className="text-base-content/70 truncate">
                    Score {fixed(shown.score ?? undefined, 2)} · PSNR {fixed(shown.val_psnr, 2)} dB · SSIM {fixed(shown.val_ssim, 3)} ·{" "}
                    {shown.gaussians?.toLocaleString("en-US") ?? "Not recorded"} Gaussians · {shown.train_seconds ?? "?"} s
                </div>
            </div>
            <details className="collapse-arrow bg-base-200 rounded-box collapse">
                <summary className="collapse-title text-sm font-medium">All {TRIALS.length} trials as a table</summary>
                <div className="collapse-content overflow-x-auto">
                    <table className="table-xs table tabular-nums">
                        <thead>
                            <tr>
                                <th className="text-right">#</th>
                                <th>Change from the best so far</th>
                                <th className="text-right">PSNR</th>
                                <th className="text-right">SSIM</th>
                                <th className="text-right">Score</th>
                                <th className="text-right">Gaussians</th>
                                <th>Kept</th>
                            </tr>
                        </thead>
                        <tbody>
                            {TRIALS.map((trial) => (
                                <tr key={trial.n}>
                                    <td className="text-right">{trial.n}</td>
                                    <td className="font-mono whitespace-nowrap">{arrow(trial.label)}</td>
                                    <td className="text-right">{fixed(trial.val_psnr, 2)}</td>
                                    <td className="text-right">{fixed(trial.val_ssim, 3)}</td>
                                    <td className="text-right">{fixed(trial.score ?? undefined, 2)}</td>
                                    <td className="text-right">{trial.gaussians?.toLocaleString("en-US")}</td>
                                    <td>{trial.accepted ? "yes" : ""}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </details>
        </div>
    );
};

// --- short run against full run ---

const HW = 560;
const HH = 300;
const [HL, HR, HT, HB] = [44, 150, 24, 40];

/** Held-out PSNR at the search's 6,000 steps and the check's 15,000, for the defaults and the winner. */
export const HoldFigure = () => {
    const lines = [
        {
            kind: "defaults" as const,
            name: "Defaults",
            short: TRIALS[0].val_psnr!,
            full: CONFIRM.baseline.val_psnr,
        },
        {
            kind: "best" as const,
            name: "Winner",
            short: WINNER.val_psnr!,
            full: CONFIRM.best.val_psnr,
        },
    ];
    const all = lines.flatMap((line) => [line.short, line.full]);
    const yTicks = ticks(Math.min(...all), Math.max(...all), 1);
    const [y0, y1] = [yTicks[0], yTicks[yTicks.length - 1]];
    const [xa, xb] = [HL + 40, HW - HR];
    const Y = (psnr: number) => HH - HB - ((psnr - y0) / (y1 - y0)) * (HH - HB - HT);
    return (
        <div className="min-w-0 space-y-2">
            <LegendRow
                items={[
                    { kind: "defaults", label: "Today's defaults" },
                    { kind: "best", label: "The search's winner" },
                ]}
            />
            {/* min-w keeps the labels readable on a phone; the wrapper scrolls, the page does not (checked at 375 px). */}
            <div className="overflow-x-auto">
                <svg
                    viewBox={`0 0 ${HW} ${HH}`}
                    role="img"
                    aria-label="Held-out PSNR: defaults 18.19 then 20.06 dB, winner 21.42 then 21.35 dB"
                    className="bg-base-100 border-base-300 rounded-box block h-auto w-full min-w-[460px] border"
                >
                    {yTicks.map((t) => (
                        <g key={t}>
                            <line x1={HL} x2={HW - 16} y1={Y(t)} y2={Y(t)} className="stroke-base-content/10" />
                            <text x={HL - 8} y={Y(t) + 4} textAnchor="end" fontSize={11} className="fill-base-content/60 tabular-nums">
                                {t}
                            </text>
                        </g>
                    ))}
                    <text transform={`translate(12 ${(HT + HH - HB) / 2}) rotate(-90)`} textAnchor="middle" fontSize={11} className="fill-base-content/60">
                        Held-out PSNR (dB)
                    </text>
                    {[
                        {
                            x: xa,
                            text: `${RUN.state.steps.toLocaleString("en-US")} steps (search)`,
                        },
                        {
                            x: xb,
                            text: `${RUN.state.final_steps.toLocaleString("en-US")} steps (check)`,
                        },
                    ].map((column) => (
                        <text key={column.text} x={column.x} y={HH - HB + 20} textAnchor="middle" fontSize={11} className="fill-base-content/60">
                            {column.text}
                        </text>
                    ))}
                    {lines.map((line) => (
                        <g key={line.name}>
                            <line
                                x1={xa}
                                x2={xb}
                                y1={Y(line.short)}
                                y2={Y(line.full)}
                                strokeWidth={2}
                                strokeLinecap="round"
                                className={line.kind === "best" ? "stroke-primary" : "stroke-info"}
                            />
                            {[
                                { x: xa, v: line.short },
                                { x: xb, v: line.full },
                            ].map((point) => (
                                <circle
                                    key={point.x}
                                    cx={point.x}
                                    cy={Y(point.v)}
                                    r={5}
                                    strokeWidth={2}
                                    className={`${line.kind === "best" ? "fill-primary" : "fill-info"} stroke-base-100`}
                                >
                                    <title>{`${line.name}: ${point.v.toFixed(2)} dB`}</title>
                                </circle>
                            ))}
                            <text x={xa - 10} y={Y(line.short) + 4} textAnchor="end" fontSize={12} className="fill-base-content tabular-nums">
                                {line.short.toFixed(2)}
                            </text>
                            <text x={xb + 10} y={Y(line.full) + 4} fontSize={12} className="fill-base-content tabular-nums">
                                {line.full.toFixed(2)} {line.name.toLowerCase()}
                            </text>
                        </g>
                    ))}
                </svg>
            </div>
        </div>
    );
};

// --- the settings ---

const WHAT: Record<string, string> = {
    max_gaussians: "Cap on the number of Gaussians",
    max_side: "Longest side of the frames trained on (px)",
    ssim_lambda: "Share of the loss that is SSIM rather than L1",
    grow_grad2d: "Screen-space gradient above which a Gaussian is split or copied",
    prune_opa: "Gaussians fainter than this are removed",
    grow_scale3d: "Size below which a Gaussian is copied and above which it is split",
    refine_stop: "Step where splitting stops; under a cap, growth stops long before it",
    reset_every: "Meant as steps between opacity resets; does nothing in gsplat 1.5.3",
    means_lr: "Learning rate for position",
    scales_lr: "Learning rate for size",
    opacities_lr: "Learning rate for opacity",
    sh0_lr: "Learning rate for base colour",
    init_opacity: "Opacity a new Gaussian starts with",
    opacity_reg: "Pushes opacity down, which thins floaters",
    scale_reg: "Pushes sizes down, which stops Gaussians swelling over gaps",
    absgrad: "AbsGS: split on the absolute gradient",
};

const range = (knob: Knob) => (knob.scale === "bool" ? "off or on" : `${formatValue(knob.low)} to ${formatValue(knob.high)}${knob.scale === "log" ? ", log" : ""}`);

/** The search space, and where the winner ended up. */
export const KnobTable = () => (
    <div className="overflow-x-auto">
        <table className="table-xs table tabular-nums">
            <thead>
                <tr>
                    <th>Setting</th>
                    <th>What it does</th>
                    <th className="text-right">Default</th>
                    <th>Searched</th>
                    <th className="text-right">Winner</th>
                </tr>
            </thead>
            <tbody>
                {KNOBS.map((knob) => {
                    const moved = BEST[knob.name] !== knob.default;
                    return (
                        <tr key={knob.name}>
                            <td className="font-mono whitespace-nowrap">{knob.name}</td>
                            <td className="min-w-48">{WHAT[knob.name] ?? ""}</td>
                            <td className="text-right whitespace-nowrap">{formatValue(knob.default)}</td>
                            <td className="text-base-content/70 whitespace-nowrap">{range(knob)}</td>
                            <td className={`text-right whitespace-nowrap ${moved ? "text-primary font-semibold" : "text-base-content/40"}`}>
                                {moved ? formatValue(BEST[knob.name]) : "unchanged"}
                            </td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    </div>
);

/** The cover: the run's scores and best-so-far line, without axes. */
export const HillClimbCover = () => {
    const [w, h, pad] = [840, 360, 36];
    const scores = TRIALS.map((trial) => trial.score ?? BEST_SO_FAR[trial.n]);
    const [lo, hi] = [Math.min(...scores), Math.max(...scores)];
    const X = (n: number) => pad + (n / (TRIALS.length - 1)) * (w - 2 * pad);
    const Y = (s: number) => h - pad - ((s - lo) / (hi - lo)) * (h - 2 * pad);
    const steps = BEST_SO_FAR.map((s, i) => `${i ? `H${X(i).toFixed(1)}` : `M${X(0).toFixed(1)}`} V${Y(s).toFixed(1)}`).join(" ");
    return (
        <svg
            viewBox={`0 0 ${w} ${h}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="The run's 38 trial scores climbing to the best"
            className="bg-base-300 block h-full w-full"
        >
            <path d={steps} fill="none" className="stroke-primary" strokeWidth={3} strokeLinejoin="round" />
            {TRIALS.map((trial) =>
                trial.score === null ? null : (
                    <circle
                        key={trial.n}
                        cx={X(trial.n)}
                        cy={Y(trial.score)}
                        r={trial.accepted ? 7 : 5}
                        className={`${trial.accepted ? "fill-primary" : "fill-base-content/30"} stroke-base-300`}
                        strokeWidth={2}
                    />
                ),
            )}
        </svg>
    );
};
