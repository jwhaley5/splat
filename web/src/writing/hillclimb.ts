// The hill climb over training settings, for the /writing/hill-climb post. The step rule is ported from
// splat/pipeline/src/splat_pipeline/search.py; the run itself comes from `hillclimb.py export` (data/hillclimb-*.json).

export type Scale = "linear" | "log" | "bool";

/** `integer` is search.py's flag: counts and pixel sizes round to whole numbers, everything else keeps four figures. */
export type Knob = { name: string; default: number | boolean; low?: number; high?: number; scale: Scale; integer?: boolean };

export type Trial = {
    n: number;
    label: string;
    config: Record<string, number | boolean>;
    score: number | null;
    accepted: boolean;
    val_psnr?: number;
    val_ssim?: number;
    gaussians?: number;
    train_seconds?: number;
    pass?: number;
    step_size?: number;
    /** Set on the runs of the starting settings that measure the noise (0, 1, 2). */
    repeat?: number;
};

export type ConfirmRun = {
    val_psnr: number;
    val_ssim: number;
    gaussians: number;
    gaussian_cap: number;
    capped_at_step: number | null;
    train_max_side: number;
    train_seconds: number;
    splat_bytes: number;
};

/** What the search maximises: held-out PSNR in dB plus `weight` times held-out SSIM (0 to 1). */
export const objective = (psnr: number, ssim: number, weight = 10) => psnr + weight * ssim;

/** A setting's value as a share of its range, on a log scale for rates and counts. */
export const toUnit = (knob: Knob, value: number) => {
    const [low, high] = [knob.low ?? 0, knob.high ?? 1];
    return knob.scale === "log" ? Math.log(value / low) / Math.log(high / low) : (value - low) / (high - low);
};

/** Back from a share of the range, clamped to it and rounded to four significant figures as the search stores it. */
export const fromUnit = (knob: Knob, unit: number, integer: boolean) => {
    const [low, high] = [knob.low ?? 0, knob.high ?? 1];
    const u = Math.min(1, Math.max(0, unit));
    const value = knob.scale === "log" ? Math.exp(Math.log(low) + u * Math.log(high / low)) : low + u * (high - low);
    return integer ? Math.round(value) : Number(value.toPrecision(4));
};

/** One step of `delta` (a share of the range) up or down; a switch flips. */
export const move = (knob: Knob, value: number | boolean, direction: 1 | -1, delta: number): number | boolean => {
    if (knob.scale === "bool" || typeof value === "boolean") return !value;
    if (value <= 0 && knob.scale === "log") return value;
    return fromUnit(knob, toUnit(knob, value) + direction * delta, knob.integer ?? false);
};

/** The best score so far after each trial. A failed trial (null score) carries the best forward. */
export const runningBest = (trials: Trial[]) => {
    let best = -Infinity;
    return trials.map((trial) => (best = trial.accepted && trial.score !== null ? trial.score : best));
};

export type Win = { n: number; label: string; score: number; gain: number };

/** The trials that moved the search, each with what it added over the best before it. The first is the starting point. */
export const wins = (trials: Trial[]): Win[] => {
    const out: Win[] = [];
    let best: number | null = null;
    for (const trial of trials) {
        if (!trial.accepted || trial.score === null) continue;
        out.push({ n: trial.n, label: trial.label, score: trial.score, gain: best === null ? 0 : trial.score - best });
        best = trial.score;
    }
    return out;
};

/** The trial that set the final best. */
export const bestTrial = (trials: Trial[]) => {
    const all = wins(trials);
    return trials.find((trial) => trial.n === all[all.length - 1]?.n);
};

/** How much of the short-run PSNR gain survived training at full length. */
export const heldGain = (short: { baseline: number; best: number }, full: { baseline: number; best: number }) => {
    const shortGain = short.best - short.baseline;
    const fullGain = full.best - full.baseline;
    return { shortGain, fullGain, share: shortGain > 0 ? fullGain / shortGain : null };
};

/** Settings where `best` differs from the knobs' defaults, in knob order. */
export const changed = (knobs: Knob[], best: Record<string, number | boolean>) => knobs.filter((knob) => best[knob.name] !== knob.default);

/** A setting's value for a table: switches as on/off, rates with four significant figures, counts with separators. */
export const formatValue = (value: number | boolean | undefined) => {
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? "on" : "off";
    if (Number.isInteger(value) && Math.abs(value) >= 1000) return value.toLocaleString("en-US");
    if (value !== 0 && Math.abs(value) < 0.01) return value.toPrecision(3).replace(/\.?0+$/, "").replace(/\.?0+e/, "e");
    return String(Number(value.toPrecision(4)));
};
