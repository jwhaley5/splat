import { Panel, StatTile } from "@/ui/parts";
import rerun from "@/writing/data/hillclimb-multi-1.json";
import { bestTrial, changed, heldGain, type Trial, wins } from "@/writing/hillclimb";
import { arrow, BEST, CONFIRM, HoldFigure, KNOBS, KnobTable, RUN, ScoreRunFigure, TRIALS } from "./HillClimbFigures";

// Post: hill climbing the training settings on one scan, whether the gain held at full length, and the tilt it exposed.
// Numbers come from the run's export (../data/hillclimb-smoke-1.json); the leveling numbers from
// `splat/scripts/level_model.py room-test-1`, which runs align.level_reconstruction on the scan's saved COLMAP model.

const WINNER = bestTrial(TRIALS)!;
const WINS = wins(TRIALS).slice(1);
const KEPT = heldGain({ baseline: TRIALS[0].val_psnr!, best: WINNER.val_psnr! }, { baseline: CONFIRM.baseline.val_psnr, best: CONFIRM.best.val_psnr });
const SCAN = RUN.state.scan_info["scan A"];
const SEARCH = RUN.state.search;
const MEDIAN_SECONDS = [...TRIALS].map((t) => t.train_seconds ?? 0).sort((a, b) => a - b)[Math.floor(TRIALS.length / 2)];
// From level_model.py on the scan's 176 placed frames, and the turn I set by hand in SuperSplat.
const LEVEL = { frames: 176, aboutX: -21.0, aboutZ: -0.5, byHand: -20, medianPitch: 22.8 };
// Trials 14 and 33 differ only in prune_opa, 0.005 against 0.004999, so their gap is a reading of run-to-run noise.
const twin = (n: number) => TRIALS.find((t) => t.n === n)!.score!;
const NOISE = Math.abs(twin(14) - twin(33));
const PASS2 = { tried: TRIALS.filter((t) => t.pass === 2).length, left: RUN.state.climber.pending.length };
// The rerun with the fixed method (../data/hillclimb-multi-1.json): three scans, measured noise, one scoring size.
const RERUN = {
    trials: rerun.state.climber.trials as Trial[],
    noise: rerun.state.noise!,
    scans: rerun.state.scans.length,
    budget: rerun.state.search.budget_minutes,
    baseline: rerun.result.confirm_baseline,
    best: rerun.result.confirm_best,
    env: rerun.result.best_env as Record<string, string>,
};
const RERUN_WINS = wins(RERUN.trials).slice(1);
// Searched moves that beat the starting score but not by the measured margin.
const NEAR_MISSES = RERUN.trials.filter((t) => !t.accepted && t.repeat === undefined && t.score !== null && t.score > RERUN.noise.mean && t.label);
const CAPPED = { baseline: CONFIRM.baseline.capped_at_step, best: CONFIRM.best.capped_at_step };

const M = ({ children, block = false }: { children: React.ReactNode; block?: boolean }) => (
    <math display={block ? "block" : "inline"} className={block ? "my-2 overflow-x-auto overflow-y-hidden py-1" : undefined}>
        {children}
    </math>
);

const Step = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
    <Panel title={`Step ${n}`}>
        <h2 className="-mt-1 text-lg font-semibold">{title}</h2>
        {children}
    </Panel>
);

const Callout = ({ children }: { children: React.ReactNode }) => (
    <div role="note" className="alert alert-soft alert-info items-start text-sm">
        <div>{children}</div>
    </div>
);

const Path = ({ children }: { children: React.ReactNode }) => <code className="text-base-content/90 break-words">{children}</code>;

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href} className="link link-secondary" target="_blank" rel="noopener noreferrer">
        {children}
    </a>
);

const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;
const thousands = (n: number) => n.toLocaleString("en-US");

const TheQuestion = () => (
    <Panel title="The question">
        <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <div className="min-w-0 space-y-2 text-sm">
                <p>
                    The best public splats have far more detail and far fewer floaters than mine. One I keep going back to was built from about 2,500 stills from a 50-megapixel camera. Mine
                    is 240 frames of phone video, trained at 960 px with a 500,000-Gaussian cap. Most of that gap is capture, and no setting fixes it. Still, I had only ever compared
                    training settings by hand, a few at a time, so I wanted to know how much the settings alone were leaving on the table.
                </p>
                <p>
                    So I moved every training setting into one place (<Path>TrainConfig</Path>) and wrote a hill climb over 16 of them. It runs as one Spot GPU job on scans that have
                    already been through COLMAP, so each trial is only training: no video, no camera solve. This is the first run, on one room.
                </p>
            </div>
            <div className="grid grid-cols-2 gap-2 self-start">
                <StatTile fact={{ label: "Trials", value: String(TRIALS.length), note: `Stopped by its ${SEARCH.budget_minutes}-minute budget, not by converging.` }} />
                <StatTile fact={{ label: "Per trial", value: `${MEDIAN_SECONDS} s`, note: `${thousands(RUN.state.steps)} training steps on an ${RUN.state.environment.gpu}, median.` }} />
                <StatTile fact={{ label: "Short-run gain", value: `+${KEPT.shortGain.toFixed(2)} dB`, note: "Held-out PSNR, winner against defaults, at the search's step count, on different-sized frames." }} />
                <StatTile fact={{ label: "At full length", value: `+${KEPT.fullGain.toFixed(2)} dB`, note: `Both retrained once for ${thousands(RUN.state.final_steps)} steps, scored on different-sized frames (step 5).` }} />
            </div>
        </div>
    </Panel>
);

const StepScore = () => (
    <Step n={1} title="What counts as better">
        <div className="max-w-3xl space-y-2 text-sm">
            <p>
                A trial trains a splat and renders it from frames it never trained on: every {RUN.state.held_out_every}th frame is held out, which for this room is {SCAN.val_views} frames
                against {SCAN.train_views} trained. It compares each render with the real frame and scores
            </p>
            <M block>
                <mtext>score</mtext>
                <mo>=</mo>
                <mtext>PSNR</mtext>
                <mo>+</mo>
                <mn>{SEARCH.ssim_weight}</mn>
                <mo>×</mo>
                <mtext>SSIM</mtext>
            </M>
            <p>
                PSNR is in decibels and rewards getting each pixel's colour right; SSIM runs from 0 to 1 and rewards getting local structure right, edges and texture, which is what reads
                as detail. Ten times SSIM puts the two on similar footing: a change from 0.80 to 0.85 SSIM counts as much as half a decibel. A change only counts as a win if it beats the
                best so far by more than {SEARCH.margin}, a guess at run-to-run noise. It was a bad guess: two trials that differed only in rounding scored {NOISE.toFixed(2)} apart
                (step 8).
            </p>
        </div>
        <Callout>
            Held-out frames come from the same video, so they sit on the same camera path. The score measures how well the splat reproduces the walk I took, not how it looks from somewhere
            I never stood, and a floater only visible from off the path costs nothing.
        </Callout>
    </Step>
);

const StepSpace = () => (
    <Step n={2} title="What it was allowed to change">
        <p className="max-w-3xl text-sm">
            Sixteen settings, each with bounds wide enough to find a different regime and tight enough to keep training from diverging. Rates and counts move on a log scale, so one step
            means a similar relative change for a learning rate and for a Gaussian count. The search kept the Gaussian cap under {thousands(RUN.state.max_gaussians_ceiling)}, four
            times today's, so it could buy some quality with a bigger file but not an unlimited amount. Two of the sixteen turned out to do nothing (step 8). Highlighted values are
            where the winner ended up.
        </p>
        <KnobTable />
    </Step>
);

const StepPass = () => (
    <Step n={3} title="How a pass moves">
        <div className="max-w-3xl space-y-2 text-sm">
            <p>
                Each setting lives on a 0 to 1 line between its bounds. A step adds or subtracts δ on that line, starting at δ = {SEARCH.start_step}, a quarter of the range. For a log-scale
                setting with bounds a and b, the value v sits at
            </p>
            <M block>
                <mi>u</mi>
                <mo>=</mo>
                <mfrac>
                    <mrow>
                        <mi>ln</mi>
                        <mi>v</mi>
                        <mo>−</mo>
                        <mi>ln</mi>
                        <mi>a</mi>
                    </mrow>
                    <mrow>
                        <mi>ln</mi>
                        <mi>b</mi>
                        <mo>−</mo>
                        <mi>ln</mi>
                        <mi>a</mi>
                    </mrow>
                </mfrac>
                <mo>,</mo>
                <mspace width="1em" />
                <msup>
                    <mi>v</mi>
                    <mo>′</mo>
                </msup>
                <mo>=</mo>
                <mi>a</mi>
                <msup>
                    <mrow>
                        <mo>(</mo>
                        <mfrac>
                            <mi>b</mi>
                            <mi>a</mi>
                        </mfrac>
                        <mo>)</mo>
                    </mrow>
                    <mrow>
                        <mi>u</mi>
                        <mo>±</mo>
                        <mi>δ</mi>
                    </mrow>
                </msup>
            </M>
            <p>
                <Path>grow_scale3d</Path> runs from 0.003 to 0.05, so its default 0.01 sits at u = 0.43 and one step down lands on 0.004949, the value in the log. A pass tries every setting
                one step up and one step down, in random order, from the best settings so far, and moves the moment one wins. Moves stack: the trial after a win starts from the new best. If a
                whole pass finds nothing, δ halves; when δ drops below {SEARCH.min_step} the search is done.
            </p>
        </div>
    </Step>
);

const StepRun = () => (
    <Step n={4} title={`The run: ${TRIALS.length} trials in ${SEARCH.budget_minutes} minutes`}>
        <p className="max-w-3xl text-sm">
            Hover the chart for any trial. The first trial is today's defaults, so its {TRIALS[0].score!.toFixed(2)} is the line everything else had to beat. Pass 1 took{" "}
            {TRIALS.filter((t) => t.pass === 1).length} trials and found {WINS.length} wins. Pass 2 had tried {PASS2.tried} of its {PASS2.tried + PASS2.left} moves, none of them better,
            when the budget ran out, which says nothing yet about whether the climb was near a peak.
        </p>
        <ScoreRunFigure />
        <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0 space-y-2 text-sm">
                <h3 className="text-base-content/60 text-xs font-semibold tracking-wide uppercase">What moved it</h3>
                <ol className="list-decimal space-y-1 pl-5 tabular-nums">
                    {WINS.map((win) => (
                        <li key={win.n}>
                            <span className="font-mono text-xs">{arrow(win.label)}</span> <span className="text-base-content/70">+{win.gain.toFixed(2)}</span>
                            {win.gain < NOISE && <span className="text-base-content/50"> (inside the noise)</span>}
                        </li>
                    ))}
                </ol>
            </div>
            <div className="min-w-0 space-y-2 text-sm">
                <h3 className="text-base-content/60 text-xs font-semibold tracking-wide uppercase">What I read into it</h3>
                <p>
                    Four wins are bigger than the {NOISE.toFixed(2)} that two all-but-identical settings differed by; the rest are not, and I would not trust them. The biggest was{" "}
                    <Path>grow_scale3d</Path>: splitting Gaussians at a smaller size, so the trainer refines detail instead of copying blobs. A higher size learning rate and AbsGS
                    densification also cleared the noise.
                </p>
                <p>
                    So did cutting the cap from 500,000 to 281,171, which surprised me; putting it back to 500,001 later scored 0.52 lower. I first read that as the extra Gaussians fitting
                    noise, but a lower cap also stops growth sooner (at full length, step {CAPPED.best} instead of {CAPPED.baseline}), which leaves more of a short run for refining what is
                    there. It shows that short runs favour a smaller cap, not why.
                </p>
                <p>
                    The settings meant to thin floaters, <Path>opacity_reg</Path> and <Path>scale_reg</Path>, did not help the score. That fits the callout in step 1: floaters off the
                    camera path are exactly what this score cannot see.
                </p>
            </div>
        </div>
    </Step>
);

const StepHold = () => (
    <Step n={5} title="Did it hold at full length?">
        <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
            <div className="min-w-0 space-y-2 text-sm">
                <p>
                    Trials are short, {thousands(RUN.state.steps)} steps, so the job ends by training the defaults and the winner for {thousands(RUN.state.final_steps)}, with early stopping
                    off so both run every step. The gain shrank from {KEPT.shortGain.toFixed(2)} dB to {KEPT.fullGain.toFixed(2)} dB, about {Math.round((KEPT.share ?? 0) * 100)}% of it.
                </p>
                <p>
                    The chart shows why. Given 2.5 times the steps, the defaults climbed almost 2 dB; the winner did not move. Most of what the search found was settings that get there
                    faster. Short trials reward converging fast, and that is not the same thing as converging higher.
                </p>
                <p>
                    Even the {KEPT.fullGain.toFixed(2)} dB that stayed is looser than it looks. The winner trains at {CONFIRM.best.train_max_side} px, and the job scored each splat on
                    held-out frames at its own size, so the two numbers come from different pictures. Each ran once, and I have no noise measurement at this length. The smaller file is
                    solid; the decibel is a hint.
                </p>
            </div>
            <HoldFigure />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatTile fact={{ label: "Held-out PSNR", value: `${CONFIRM.baseline.val_psnr} → ${CONFIRM.best.val_psnr} dB` }} />
            <StatTile fact={{ label: "Held-out SSIM", value: `${CONFIRM.baseline.val_ssim} → ${CONFIRM.best.val_ssim}` }} />
            <StatTile fact={{ label: "Gaussians", value: `${thousands(CONFIRM.baseline.gaussians)} → ${thousands(CONFIRM.best.gaussians)}`, note: `The cap was ${thousands(CONFIRM.best.gaussian_cap)}; see the limits.` }} />
            <StatTile fact={{ label: "File", value: `${mb(CONFIRM.baseline.splat_bytes)} → ${mb(CONFIRM.best.splat_bytes)}`, note: `Training took ${CONFIRM.baseline.train_seconds} s and ${CONFIRM.best.train_seconds} s.` }} />
        </div>
    </Step>
);

const StepUpright = () => (
    <Step n={6} title="Looking at it, and why it was tilted">
        <div className="max-w-3xl space-y-2 text-sm">
            <p>
                A score is not a look, so I opened the winner in SuperSplat. It looked good, but the room was tilted, and I had to turn it {LEVEL.byHand}° about X before the floor was flat.
                That is not the search's fault. This scan has no ARKit poses, and without them the pipeline kept COLMAP's coordinate frame, whose "up" is just however the camera was held at
                the start.
            </p>
            <p>
                The cameras themselves know better. I film holding the phone level from side to side, so the right edge of every frame is close to horizontal however far the phone tips
                up or down. Walking around a room points those right edges in every direction, and the only direction at right angles to all of them is vertical. With r<sub>i</sub> the
                right axis of camera i, up is the unit vector
            </p>
            <M block>
                <mi>u</mi>
                <mo>=</mo>
                <munder>
                    <mrow>
                        <mi>arg</mi>
                        <mo>⁡</mo>
                        <mi>min</mi>
                    </mrow>
                    <mrow>
                        <mo>‖</mo>
                        <mi>u</mi>
                        <mo>‖</mo>
                        <mo>=</mo>
                        <mn>1</mn>
                    </mrow>
                </munder>
                <munder>
                    <mo>∑</mo>
                    <mi>i</mi>
                </munder>
                <msup>
                    <mrow>
                        <mo>(</mo>
                        <msub>
                            <mi>r</mi>
                            <mi>i</mi>
                        </msub>
                        <mo>·</mo>
                        <mi>u</mi>
                        <mo>)</mo>
                    </mrow>
                    <mn>2</mn>
                </msup>
            </M>
            <p>
                which is the smallest singular vector of the stacked right axes. The average image-down direction only decides which way that vector points. Averaging image-down on its own
                would be wrong: I held the phone pitched down about {LEVEL.medianPitch}° for most of the walk, and that pitch would stay in the answer.
            </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatTile fact={{ label: "Turned by hand", value: `${LEVEL.byHand}° about X`, note: "In SuperSplat, by eye, until the floor looked flat." }} />
            <StatTile fact={{ label: "Found from the cameras", value: `${LEVEL.aboutX.toFixed(1)}° about X`, note: `And ${LEVEL.aboutZ}° about Z, from ${LEVEL.frames} placed frames.` }} />
            <StatTile fact={{ label: "Camera pitch", value: `${LEVEL.medianPitch}° down`, note: "Median over the walk, after leveling." }} />
            <StatTile fact={{ label: "Scale", value: "Unchanged", note: "Leveling only rotates. Without poses the scan is still in COLMAP's units, not metres." }} />
        </div>
        <p className="max-w-3xl text-sm">
            The pipeline now does this when it solves a scan without poses (<Path>align.level_reconstruction</Path>), and skips it when the frames disagree about which way is down.
            Datasets solved before the change, like the ones the hill climb reuses, keep their old frame until they go through COLMAP again. Scans with ARKit poses were already upright
            and in metres, as the post on Umeyama's fit explains.
        </p>
    </Step>
);

const StepCapture = () => (
    <Step n={7} title="What settings cannot fix">
        <div className="max-w-3xl space-y-2 text-sm">
            <p>
                A decibel and a smaller file are worth having, but they do not close the gap to a 2,500-photo scene. That gap is in what the camera saw. The guides I trust agree on the
                shape of a good capture: 60 to 80% overlap between neighbouring shots, so each point shows up in three to five of them; moving the camera between shots instead of turning
                on the spot, because a turn with no movement gives COLMAP no depth to work with; and the room covered from low, middle and high. For a room that comes to roughly 150 to 400
                photos (<A href="https://docs.vulkan.org/samples/latest/samples/complex/render_octomap/Tutorials/capturing-gaussian-splats.html">Vulkan's capture guide</A>,{" "}
                <A href="https://radiancefields.com/how-to-capture-radiance-fields">RadianceFields</A>).
            </p>
            <p>
                The phone already knows where it is while it records, so that is where I am going next: the app telling you to take a step or turn about 15° before the next shot, warning
                when you spin in place, and showing which parts of the room have been seen from fewer than three places.
            </p>
        </div>
    </Step>
);

const StepRerun = () => (
    <Step n={9} title="The rerun, with the fixes">
        <div className="max-w-3xl space-y-2 text-sm">
            <p>
                With those fixes I ran it again on {RERUN.scans} scans at once, room-test-1 and two others, for {RERUN.budget} minutes. The three runs of the defaults scored{" "}
                {RERUN.noise.scores.map((score) => score.toFixed(2)).join(", ")}: a spread of {RERUN.noise.spread.toFixed(2)} from the seed alone, so a move had to win by{" "}
                {RERUN.noise.margin.toFixed(2)}. Each trial now trains all three scans, so the budget bought {RERUN.trials.length - RERUN.noise.scores.length} moves instead of 37.
            </p>
            <p>
                Only {RERUN_WINS.length} moves cleared that bar, and they are the two biggest from the first run:{" "}
                {RERUN_WINS.map((win, index) => (
                    <span key={win.n}>
                        {index > 0 && " and "}
                        <Path>{arrow(win.label)}</Path> (+{win.gain.toFixed(2)})
                    </span>
                ))}
                . {NEAR_MISSES.length} other moves scored above the defaults without beating the best by the margin, including <Path>scales_lr</Path> and the smaller cap, which the first run had kept. They may
                be real; this run cannot tell.
            </p>
            <p>
                Trained for {thousands(rerun.state.final_steps)} steps on room-test-1 and scored on the same 960 px frames, the two changes gained{" "}
                {(RERUN.best.val_psnr - RERUN.baseline.val_psnr).toFixed(2)} dB, with a file about the same size. That is smaller than the first run's 1.29 dB and it is the number I
                trust. The budget ran out in pass 1, so the search is not finished.
            </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatTile fact={{ label: "Measured noise", value: `${RERUN.noise.spread.toFixed(2)}`, note: "Spread of the score over three seeds of the defaults." }} />
            <StatTile fact={{ label: "Held-out PSNR", value: `${RERUN.baseline.val_psnr} → ${RERUN.best.val_psnr} dB`, note: "room-test-1, 15,000 steps, 960 px frames." }} />
            <StatTile fact={{ label: "Held-out SSIM", value: `${RERUN.baseline.val_ssim} → ${RERUN.best.val_ssim}` }} />
            <StatTile fact={{ label: "Settings changed", value: String(Object.keys(RERUN.env).length), note: `To try them on a job: ${Object.entries(RERUN.env).map(([name, value]) => `${name}=${value}`).join(", ")}.` }} />
        </div>
    </Step>
);

const StepLimits = () => (
    <Step n={8} title="What the first run does not show">
        <ul className="max-w-3xl list-disc space-y-1.5 pl-5 text-sm">
            <li>
                <span className="font-medium">One room.</span> The winner's {changed(KNOBS, BEST).length} changed settings may be tuned to this room. The next run searches three scans at
                once.
            </li>
            <li>
                <span className="font-medium">Noise bigger than the margin.</span> Two trials whose settings differed only by 0.005 against 0.004999 in <Path>prune_opa</Path> scored{" "}
                {NOISE.toFixed(2)} apart, eight times the {SEARCH.margin} margin. Five of the {WINS.length} wins are smaller than that, and the four larger ones were measured once each.
                The job now trains the starting settings three times with different seeds, takes their mean as the score to beat and twice their spread as the margin.
            </li>
            <li>
                <span className="font-medium">Two settings that do nothing.</span> In gsplat 1.5.3 the opacity reset never runs: its test,{" "}
                <Path>step % reset_every == 0 &amp; step &gt; 0</Path>, parses as <Path>step % reset_every == (0 &amp; step) &gt; 0</Path>, which is never true. So the kept change to{" "}
                <Path>reset_every</Path>, +0.09, was noise by construction. <Path>refine_stop</Path> does nothing under a cap either, because growth stops at the cap long before it: three
                trials differing only in it scored 30.06, 29.93 and 29.96. Neither is searched any more.
            </li>
            <li>
                <span className="font-medium">Scores at different sizes.</span> Held-out frames were loaded at each trial's <Path>max_side</Path>, so the +0.30 for training at 1,160 px
                compared PSNR on bigger pictures with PSNR on smaller ones. Every trial is now scored on the same held-out frames at 960 px.
            </li>
            <li>
                <span className="font-medium">Same-video frames.</span> The score cannot see off-path floaters (step 1).
            </li>
            <li>
                <span className="font-medium">No side-by-side look.</span> I looked at the winner but have no defaults splat of this room to compare it with, so "looks better" is not yet
                established.
            </li>
            <li>
                <span className="font-medium">The cap is not a ceiling.</span> The winner ended with {thousands(CONFIRM.best.gaussians)} Gaussians under a cap of{" "}
                {thousands(CONFIRM.best.gaussian_cap)}. Growth stops after the refinement step that crosses the cap, and one refinement can split or copy tens of thousands of
                Gaussians at once.
            </li>
            <li>
                <span className="font-medium">Not converged.</span> The budget ended the search in pass 2 at step size {SEARCH.start_step}, with {PASS2.left} of its moves untried.
            </li>
        </ul>
    </Step>
);

/** The post's body; PostLayout adds the title, date and tags. */
export const HillClimbPost = () => (
    <div className="space-y-4">
        <div className="max-w-3xl space-y-3">
            <p>
                The earlier posts were about getting a scan into metres and drawing it on a phone. This one is about the step in between, training, and a question I had been putting off:
                are my training settings any good? I let a hill climb answer it on one room, then checked whether its answer held up.
            </p>
            <p>
                The short version: the search found about 3 dB on short runs, and at full length the winner scored 1.3 dB higher with a file 28% smaller. Checking the method afterwards
                loosened that: run-to-run noise was eight times the margin I had guessed, two of the settings do nothing, and the winner was scored on bigger frames. Step 8 has what I
                changed. Opening the result also exposed a tilt that had nothing to do with training.
            </p>
        </div>

        <TheQuestion />
        <StepScore />
        <StepSpace />
        <StepPass />
        <StepRun />
        <StepHold />
        <StepUpright />
        <StepCapture />
        <StepLimits />
        <StepRerun />
    </div>
);
