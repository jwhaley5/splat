import { describe, expect, it } from "vitest";
import run from "./data/hillclimb-smoke-1.json";
import { bestTrial, changed, formatValue, heldGain, type Knob, move, objective, runningBest, type Trial, wins } from "./hillclimb";

const knobs = run.state.knobs as Knob[];
const trials = run.state.climber.trials as Trial[];
const knob = (name: string) => knobs.find((k) => k.name === name)!;

describe("hill climb step rule", () => {
    it("reproduces the moves the job made, on log and linear scales", () => {
        // From the run's own log: grow_scale3d 0.01 -> 0.004949, max_side 960 -> 1160, max_gaussians 500000 -> 281171, prune_opa 0.005 -> 0.002364.
        expect(move(knob("grow_scale3d"), 0.01, -1, 0.25)).toBe(0.004949);
        expect(move(knob("max_side"), 960, 1, 0.25)).toBe(1160);
        expect(move(knob("max_gaussians"), 500_000, -1, 0.25)).toBe(281_171);
        expect(move(knob("prune_opa"), 0.005, -1, 0.25)).toBe(0.002364);
        expect(move(knob("absgrad"), false, 1, 0.25)).toBe(true);
    });

    it("rounds only the settings the search marks as whole numbers", () => {
        // opacity_reg starts at 0, a whole number, but is a rate: the job moved it to 0.005, not 0.
        expect(move(knob("opacity_reg"), 0, 1, 0.25)).toBe(0.005);
        expect(knob("opacity_reg").integer).toBe(false);
    });

    it("clamps at the bounds and leaves a log setting at zero alone", () => {
        expect(move(knob("max_side"), 1440, 1, 0.25)).toBe(1440);
        expect(move({ name: "r", default: 0, low: 0.001, high: 1, scale: "log" }, 0, 1, 0.25)).toBe(0);
    });
});

describe("the run", () => {
    it("scores each trial as PSNR plus ten times SSIM", () => {
        for (const trial of trials) expect(objective(trial.val_psnr!, trial.val_ssim!)).toBeCloseTo(trial.score!, 2);
    });

    it("only ever raises the best, and ends at the job's best score", () => {
        const best = runningBest(trials);
        for (let i = 1; i < best.length; i++) expect(best[i]).toBeGreaterThanOrEqual(best[i - 1]);
        expect(best[best.length - 1]).toBeCloseTo(run.state.climber.best_score, 6);
    });

    it("lists the wins with gains above the noise margin", () => {
        const all = wins(trials);
        expect(all[0]).toMatchObject({ n: 0, label: "start", gain: 0 });
        expect(all).toHaveLength(10);
        for (const win of all.slice(1)) expect(win.gain).toBeGreaterThan(run.state.search.margin);
        expect(bestTrial(trials)?.label).toBe("prune_opa 0.005 -> 0.002364");
    });

    it("names the nine settings the winner changed", () => {
        expect(changed(knobs, run.result.best as Record<string, number | boolean>).map((k) => k.name)).toEqual([
            "max_gaussians", "max_side", "ssim_lambda", "prune_opa", "grow_scale3d", "reset_every", "scales_lr", "opacities_lr", "absgrad",
        ]);
    });

    it("keeps about two fifths of the short-run gain at full length", () => {
        const best = bestTrial(trials)!;
        const kept = heldGain(
            { baseline: trials[0].val_psnr!, best: best.val_psnr! },
            { baseline: run.result.confirm_baseline.val_psnr, best: run.result.confirm_best.val_psnr },
        );
        expect(kept.shortGain).toBeCloseTo(3.232, 3);
        expect(kept.fullGain).toBeCloseTo(1.29, 2);
        expect(kept.share).toBeCloseTo(0.4, 1);
        expect(heldGain({ baseline: 1, best: 1 }, { baseline: 1, best: 2 }).share).toBeNull();
    });
});

describe("formatValue", () => {
    it("formats switches, counts, rates and missing values", () => {
        expect(formatValue(true)).toBe("on");
        expect(formatValue(281_171)).toBe("281,171");
        expect(formatValue(0.002364)).toBe("0.00236");
        expect(formatValue(0.325)).toBe("0.325");
        expect(formatValue(0)).toBe("0");
        expect(formatValue(undefined)).toBeNull();
    });
});
