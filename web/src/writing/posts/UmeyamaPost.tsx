import { useMemo, useState } from "react";
import { Panel, StatTile } from "@/ui/parts";
import { boxView, Centre, Cloud, Curve, Figure, Grid, Legend, makeView, Misses } from "@/writing/Plot";
import { RealScanPanel } from "./UmeyamaFigures";
import {
    add,
    apply,
    DEFAULT_MADE,
    DEG,
    det,
    errorAtAngle,
    errorAtScale,
    errorOf,
    fit,
    type Fit,
    type Made,
    makeTarget,
    type Mat,
    naiveRotation,
    naiveScale,
    PATTERN,
    rot,
    scale,
    sub,
    type Vec,
} from "@/writing/umeyama";

// Post: putting a scan into real metres (Umeyama's fit), rebuilt step by step with live plots. Equations are MathML,
// which browsers render natively; nothing is loaded from elsewhere.

const num = (x: number, digits = 2) => {
    const text = x.toFixed(digits);
    return /^-0(\.0*)?$/.test(text) ? text.slice(1) : text;
};

// --- MathML shorthands ---
const M = ({ children, block = false }: { children: React.ReactNode; block?: boolean }) => (
    <math display={block ? "block" : "inline"} className={block ? "my-2 overflow-x-auto overflow-y-hidden py-1" : undefined}>
        {children}
    </math>
);
const Sub = ({ b, s }: { b: React.ReactNode; s: React.ReactNode }) => (
    <msub>
        {typeof b === "string" ? <mi>{b}</mi> : b}
        {typeof s === "string" ? <mi>{s}</mi> : s}
    </msub>
);
const Frac = ({ n, d }: { n: React.ReactNode; d: React.ReactNode }) => (
    <mfrac>
        <mrow>{n}</mrow>
        <mrow>{d}</mrow>
    </mfrac>
);
const OneOverN = () => <Frac n={<mn>1</mn>} d={<mi>n</mi>} />;
const SumI = () => (
    <munderover>
        <mo>∑</mo>
        <mrow>
            <mi>i</mi>
            <mo>=</mo>
            <mn>1</mn>
        </mrow>
        <mi>n</mi>
    </munderover>
);
const Norm = ({ children }: { children: React.ReactNode }) => (
    <mrow>
        <mo>‖</mo>
        {children}
        <mo>‖</mo>
    </mrow>
);
const T = () => <mo>⊤</mo>;
const Tr = ({ b }: { b: string }) => (
    <msup>
        <mi>{b}</mi>
        <T />
    </msup>
);
const MatrixM = ({ m }: { m: Mat }) => (
    <mrow>
        <mo>[</mo>
        <mtable>
            {m.map((row, i) => (
                <mtr key={i}>
                    {row.map((v, j) => (
                        <mtd key={j}>
                            <mn>{num(v)}</mn>
                        </mtd>
                    ))}
                </mtr>
            ))}
        </mtable>
        <mo>]</mo>
    </mrow>
);
const Sigma = () => <Sub b={<mi mathvariant="normal">Σ</mi>} s={<mrow><mi>x</mi><mi>y</mi></mrow>} />;
const Primed = ({ b }: { b: string }) => (
    <msubsup>
        <mi>{b}</mi>
        <mi>i</mi>
        <mo>′</mo>
    </msubsup>
);

// --- page pieces ---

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

const Slider = ({
    label,
    value,
    min,
    max,
    step,
    onChange,
    shown,
    tone = "range-primary",
}: {
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    onChange: (v: number) => void;
    shown: string;
    tone?: string;
}) => (
    <label className="flex min-w-0 items-center gap-2 text-sm">
        <span className="text-base-content/70 shrink-0">{label}</span>
        <input type="range" className={`range range-xs ${tone} min-w-0 flex-1`} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
        <span className="w-14 shrink-0 text-right font-medium tabular-nums">{shown}</span>
    </label>
);

const Readout = ({ children }: { children: React.ReactNode }) => <p className="text-base-content/70 text-sm tabular-nums">{children}</p>;

const radius = (points: Vec[], k = 1) => Math.max(...points.map((p) => k * Math.hypot(p[0], p[1])));

// --- the steps ---

const StepGoal = ({ x, y }: { x: Vec[]; y: Vec[] }) => {
    const v = makeView([...x, ...y]);
    return (
        <Step n={0} title="The goal">
            <div className="grid gap-4 lg:grid-cols-2">
                <Figure label="The pattern X and the moved copy Y">
                    <Grid v={v} />
                    <Cloud v={v} points={x} tone="x" />
                    <Cloud v={v} points={y} tone="y" />
                    <Legend items={[{ tone: "x", label: "X, the pattern" }, { tone: "y", label: "Y, the moved copy" }]} />
                </Figure>
                <div className="space-y-2 text-sm">
                    <p>
                        Two lists of points, where point <i>i</i> of the <span className="text-info font-semibold">blue</span> list matches point <i>i</i> of the{" "}
                        <span className="text-primary font-semibold">amber</span> list. The amber cloud is the blue one turned, scaled and moved, plus a little noise. The big dot is point 1 of
                        each. Change how the amber cloud was made with the sliders above.
                    </p>
                    <p>
                        We want a scale <M><mi>c</mi></M>, a rotation <M><mi>R</mi></M> and a shift <M><mi>t</mi></M> so that every point lands close to its match:
                    </p>
                    <M block>
                        <Sub b="y" s="i" />
                        <mo>≈</mo>
                        <mi>c</mi>
                        <mi>R</mi>
                        <Sub b="x" s="i" />
                        <mo>+</mo>
                        <mi>t</mi>
                    </M>
                    <p>"Best" means least squares: the smallest average squared miss.</p>
                    <M block>
                        <msup>
                            <mi>e</mi>
                            <mn>2</mn>
                        </msup>
                        <mo>=</mo>
                        <OneOverN />
                        <SumI />
                        <msup>
                            <Norm>
                                <Sub b="y" s="i" />
                                <mo>−</mo>
                                <mo>(</mo>
                                <mi>c</mi>
                                <mi>R</mi>
                                <Sub b="x" s="i" />
                                <mo>+</mo>
                                <mi>t</mi>
                                <mo>)</mo>
                            </Norm>
                            <mn>2</mn>
                        </msup>
                    </M>
                </div>
            </div>
            <Callout>
                <b>Notation.</b> ‖v‖² is a squared length. Aᵀ is the transpose; for a rotation, Rᵀ undoes R. tr(A) is the sum of the diagonal. det(R) is +1 for a rotation and −1 for a mirror
                flip, which is the whole of step 4.
            </Callout>
        </Step>
    );
};

const StepCentre = ({ x, y, f }: { x: Vec[]; y: Vec[]; f: Fit }) => {
    const [u, setU] = useState(0);
    const xu = x.map((p) => sub(p, scale(u, f.meanX)));
    const yu = y.map((p) => sub(p, scale(u, f.meanY)));
    const v = makeView([...x, ...y, ...f.xc, ...f.yc]);
    return (
        <Step n={1} title="Slide both clouds to the origin">
            <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                    <Figure label="Both clouds sliding so their centres sit at the origin">
                        <Grid v={v} />
                        <Cloud v={v} points={xu} tone="x" />
                        <Cloud v={v} points={yu} tone="y" />
                        <Centre v={v} p={scale(1 - u, f.meanX)} tone="x" />
                        <Centre v={v} p={scale(1 - u, f.meanY)} tone="y" />
                        <Legend items={[{ tone: "x", label: "X" }, { tone: "y", label: "Y" }]} />
                    </Figure>
                    <Slider label="Original" value={u} min={0} max={1} step={0.01} onChange={setU} shown={u === 1 ? "centred" : `${Math.round(u * 100)}%`} />
                </div>
                <div className="space-y-2 text-sm">
                    <p>
                        The shift is the easy unknown. Move each cloud so its centre (the average of its points, the + marks) sits at the origin, and the shift disappears: only rotation and
                        scale are left.
                    </p>
                    <M block>
                        <Sub b="μ" s="x" />
                        <mo>=</mo>
                        <OneOverN />
                        <mo>∑</mo>
                        <Sub b="x" s="i" />
                        <mspace width="2em" />
                        <Primed b="x" />
                        <mo>=</mo>
                        <Sub b="x" s="i" />
                        <mo>−</mo>
                        <Sub b="μ" s="x" />
                    </M>
                    <p>We also measure how spread out X is; the scale needs it in step 5.</p>
                    <M block>
                        <msubsup>
                            <mi>σ</mi>
                            <mi>x</mi>
                            <mn>2</mn>
                        </msubsup>
                        <mo>=</mo>
                        <OneOverN />
                        <mo>∑</mo>
                        <msup>
                            <Norm>
                                <Primed b="x" />
                            </Norm>
                            <mn>2</mn>
                        </msup>
                    </M>
                    <Readout>
                        μx = ({num(f.meanX[0])}, {num(f.meanX[1])}) · μy = ({num(f.meanY[0])}, {num(f.meanY[1])}) · σx² = {num(f.varX)} · σy² = {num(f.varY)}
                    </Readout>
                    <Callout>The shift comes back at the very end: where Y's centre is, minus where X's centre lands after turning and scaling.</Callout>
                </div>
            </div>
        </Step>
    );
};

const StepAngle = ({ f }: { f: Fit }) => {
    const [deg, setDeg] = useState(-70);
    const r = rot(deg * DEG);
    const fitted = f.xc.map((p) => scale(f.scale, apply(r, p)));
    const v = boxView(Math.max(radius(f.yc), radius(f.xc, f.scale)));
    const best = f.angle / DEG;
    const a = f.cov[0][0] + f.cov[1][1];
    const b = f.cov[1][0] - f.cov[0][1];
    return (
        <Step n={2} title="Rotation: find the angle with the lowest error">
            <p className="text-sm">
                With both clouds centred, try angles. The red lines are each point's miss; the curve on the right is the total error for every angle. It is a smooth bowl with one lowest
                point. Finding it is the whole job; the rest is how to do it in any number of dimensions.
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
                <Figure label="The fit at the angle you chose, with each point's miss">
                    <Grid v={v} />
                    <Misses v={v} a={f.yc} b={fitted} />
                    <Cloud v={v} points={f.yc} tone="y" />
                    <Cloud v={v} points={fitted} tone="x" hollow />
                    <Legend items={[{ tone: "y", label: "Y, centred" }, { tone: "x", label: "c·R(φ)·X, centred", hollow: true }, { tone: "miss", label: "misses" }]} />
                </Figure>
                <Curve
                    fn={(d) => errorAtAngle(f, d * DEG)}
                    x0={-180}
                    x1={180}
                    xTicks={[-180, -90, 0, 90, 180]}
                    xFormat={(t) => `${t}°`}
                    xLabel="angle φ you try"
                    yLabel="total error e²"
                    marks={[
                        { at: best, tone: "best", label: `best φ* = ${num(best, 0)}°` },
                        { at: deg, tone: "x", label: "you" },
                    ]}
                />
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1 basis-64">
                    <Slider label="Try angle φ" value={deg} min={-180} max={180} step={1} onChange={setDeg} shown={`${deg}°`} tone="range-info" />
                </div>
                <button className="btn btn-sm btn-outline" onClick={() => setDeg(Math.round(best))}>
                    Snap to best
                </button>
            </div>
            <Readout>
                Error at your angle {num(errorAtAngle(f, deg * DEG), 3)} · lowest possible <span className="text-success font-semibold">{num(f.error, 3)}</span> at φ* = {num(best, 1)}°
            </Readout>
            <div className="text-sm">
                <p>
                    <b>Why a bowl?</b> Turning a point does not change its length, so only the middle term of one point's error depends on R:
                </p>
                <M block>
                    <msup>
                        <Norm>
                            <msup>
                                <mi>y</mi>
                                <mo>′</mo>
                            </msup>
                            <mo>−</mo>
                            <mi>c</mi>
                            <mi>R</mi>
                            <msup>
                                <mi>x</mi>
                                <mo>′</mo>
                            </msup>
                        </Norm>
                        <mn>2</mn>
                    </msup>
                    <mo>=</mo>
                    <msup>
                        <Norm>
                            <msup>
                                <mi>y</mi>
                                <mo>′</mo>
                            </msup>
                        </Norm>
                        <mn>2</mn>
                    </msup>
                    <mo>−</mo>
                    <mn>2</mn>
                    <mi>c</mi>
                    <munder>
                        <mrow>
                            <msup>
                                <mi>y</mi>
                                <mrow>
                                    <mo>′</mo>
                                    <T />
                                </mrow>
                            </msup>
                            <mi>R</mi>
                            <msup>
                                <mi>x</mi>
                                <mo>′</mo>
                            </msup>
                        </mrow>
                        <mtext>only this depends on R</mtext>
                    </munder>
                    <mo>+</mo>
                    <msup>
                        <mi>c</mi>
                        <mn>2</mn>
                    </msup>
                    <msup>
                        <Norm>
                            <msup>
                                <mi>x</mi>
                                <mo>′</mo>
                            </msup>
                        </Norm>
                        <mn>2</mn>
                    </msup>
                </M>
                <p>
                    So the smallest error is the largest alignment score <M><mi>tr</mi><mo>(</mo><Tr b="R" /><Sigma /><mo>)</mo></M>, where <M><Sigma /></M> is the cross-covariance: a small
                    table of how Y's coordinates move with X's.
                </p>
                <M block>
                    <Sigma />
                    <mo>=</mo>
                    <OneOverN />
                    <mo>∑</mo>
                    <Primed b="y" />
                    <msup>
                        <Primed b="x" />
                        <T />
                    </msup>
                    <mo>=</mo>
                    <MatrixM m={f.cov} />
                    <mspace width="1em" />
                    <mo>⇒</mo>
                    <mspace width="1em" />
                    <msup>
                        <mi>φ</mi>
                        <mo>*</mo>
                    </msup>
                    <mo>=</mo>
                    <mi>atan2</mi>
                    <mo>(</mo>
                    <mn>{num(b)}</mn>
                    <mo>,</mo>
                    <mn>{num(a)}</mn>
                    <mo>)</mo>
                    <mo>=</mo>
                    <mn>{num(best, 1)}</mn>
                    <mo>°</mo>
                </M>
            </div>
            <Callout>In 2D the score is a single wave in φ, and the error bowl is that wave upside down. In 3D there is no single angle to read off, which is why the SVD (next) exists.</Callout>
        </Step>
    );
};

const StepSvd = ({ f }: { f: Fit }) => {
    const [u, setU] = useState(0);
    const [w1, w2, w3] = [Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, u - 1)), Math.min(1, Math.max(0, u - 2))];
    const move = (p: Vec): Vec => {
        const q = apply(rot(f.vAngle * w1), p);
        const stretched: Vec = [q[0] * (1 + (f.d1 - 1) * w2), q[1] * (1 + (f.d2 - 1) * w2)];
        return apply(rot(f.uAngle * w3), stretched);
    };
    const v = boxView(Math.max(1, f.d1, Math.abs(f.d2)) * 1.2, 0);
    const ring: Vec[] = Array.from({ length: 97 }, (_, i) => [Math.cos((i / 96) * 2 * Math.PI), Math.sin((i / 96) * 2 * Math.PI)]);
    const [e1, e2] = [move([1, 0]), move([0, 1])];
    const caption =
        u <= 0 ? "A plain circle. Red dot (1, 0), green dot (0, 1)." : u < 1 ? "① Vᵀ turns everything." : u < 2 ? "② D stretches along the axes." : u < 3 ? "③ U turns it again." : "Done: the ellipse is where Σxy sends the circle.";
    const line = (pts: Vec[]) => pts.map((p) => `${v.x(p[0])},${v.y(p[1])}`).join(" ");
    return (
        <Step n={3} title="The SVD: turn, stretch, turn">
            <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                    <Figure label="A unit circle pushed through the cross-covariance one move at a time">
                        <Grid v={v} />
                        <polyline points={line(ring)} fill="none" className="stroke-base-content/40" strokeWidth={1.4} strokeDasharray="4 4" />
                        <polyline points={line(ring.map(move))} className="stroke-info fill-info/10" strokeWidth={2.8} />
                        <line x1={v.x(0)} y1={v.y(0)} x2={v.x(e1[0])} y2={v.y(e1[1])} className="stroke-error" strokeWidth={2.5} />
                        <circle cx={v.x(e1[0])} cy={v.y(e1[1])} r={7} className="fill-error" />
                        <line x1={v.x(0)} y1={v.y(0)} x2={v.x(e2[0])} y2={v.y(e2[1])} className="stroke-success" strokeWidth={2.5} />
                        <circle cx={v.x(e2[0])} cy={v.y(e2[1])} r={7} className="fill-success" />
                    </Figure>
                    <Slider label="Start" value={u} min={0} max={3} step={0.01} onChange={setU} shown={u >= 3 ? "done" : `${num(u, 1)}/3`} />
                    <p className="text-base-content/60 text-xs">{caption}</p>
                </div>
                <div className="space-y-2 text-sm">
                    <M block>
                        <Sigma />
                        <mo>=</mo>
                        <mi>U</mi>
                        <mi>D</mi>
                        <Tr b="V" />
                    </M>
                    <p>
                        Every square matrix splits into three simple moves: <b>Vᵀ</b> a rotation, <b>D</b> a stretch along the axes by d₁ and d₂, <b>U</b> another rotation.
                    </p>
                    <p>The stretch says how strongly the clouds agree; it says nothing about which way to turn. Drop it and keep the two rotations:</p>
                    <M block>
                        <mi>R</mi>
                        <mo>=</mo>
                        <mi>U</mi>
                        <Tr b="V" />
                    </M>
                    <Readout>
                        Vᵀ turns {num(f.vAngle / DEG, 1)}° · D = diag({num(f.d1)}, {num(f.d2)})
                        {f.d2 < 0 && <span className="text-error"> (negative: a flip hiding here, see step 4)</span>} · U turns {num(f.uAngle / DEG, 1)}°
                    </Readout>
                    <Readout>
                        Together: {num(f.vAngle / DEG, 1)}° + {num(f.uAngle / DEG, 1)}° = <span className="text-success font-semibold">{num((f.uAngle + f.vAngle) / DEG, 1)}°</span>, the same φ* as step
                        2.
                    </Readout>
                    <Callout>tr(RᵀΣ) is largest when R = UVᵀ: the best you can do is line each stretch direction up with itself and collect d₁ + d₂.</Callout>
                </div>
            </div>
        </Step>
    );
};

const StepMirror = ({ made, x }: { made: Made; x: Vec[] }) => {
    const [mirror, setMirror] = useState(true);
    const f = useMemo(() => fit(x, makeTarget(made, mirror)), [x, made, mirror]);
    const panels: { title: string; r: Mat; c: number }[] = [
        { title: "Naive: R = U Vᵀ", r: naiveRotation(f), c: naiveScale(f) },
        { title: "Umeyama: R = U S Vᵀ", r: f.rotation, c: f.scale },
    ];
    const v = boxView(Math.max(radius(f.yc), radius(f.xc, Math.max(f.scale, naiveScale(f)))));
    return (
        <Step n={4} title="The mirror trap, and Umeyama's fix">
            <p className="text-sm">
                D is never negative, so whether the best match is a flip hides in the signs of U and V. Multiply them as UVᵀ and you can get det = −1: a mirror image, not a rotation. A
                mirrored F can fit noisy points better, but no real motion does that.
            </p>
            <label className="flex items-center gap-3 text-sm">
                <input type="checkbox" className="toggle toggle-sm toggle-primary" checked={mirror} onChange={(e) => setMirror(e.target.checked)} />
                Make Y a mirror image of X (the trap)
            </label>
            <div className="grid gap-4 md:grid-cols-2">
                {panels.map((panel) => {
                    const fitted = f.xc.map((p) => scale(panel.c, apply(panel.r, p)));
                    const d = det(panel.r);
                    return (
                        <div key={panel.title} className="space-y-2">
                            <h3 className="text-sm font-semibold">{panel.title}</h3>
                            <Figure label={`${panel.title} fitted to the target`}>
                                <Grid v={v} />
                                <Cloud v={v} points={f.yc} tone="y" />
                                <Cloud v={v} points={fitted} tone="x" hollow />
                                <Legend items={[{ tone: "y", label: "Y, centred" }, { tone: "x", label: "fit", hollow: true }]} />
                            </Figure>
                            <Readout>
                                det(R) = <span className={d > 0 ? "text-success font-semibold" : "text-error font-semibold"}>{num(d, 0)}</span>, {d > 0 ? "a true rotation" : "a mirror flip, not a legal move"} ·
                                error {num(errorOf(f, panel.c, panel.r), 3)}
                            </Readout>
                        </div>
                    );
                })}
            </div>
            <div className="text-sm">
                <p>The fix is a sign guard S that flips the weakest direction only when needed:</p>
                <M block>
                    <mi>S</mi>
                    <mo>=</mo>
                    <mrow>
                        <mo>{"{"}</mo>
                        <mtable columnalign="left">
                            <mtr>
                                <mtd>
                                    <mi>I</mi>
                                </mtd>
                                <mtd>
                                    <mtext>if det(U)·det(Vᵀ) ≥ 0</mtext>
                                </mtd>
                            </mtr>
                            <mtr>
                                <mtd>
                                    <mi>diag</mi>
                                    <mo>(</mo>
                                    <mn>1</mn>
                                    <mo>,</mo>
                                    <mo>…</mo>
                                    <mo>,</mo>
                                    <mn>1</mn>
                                    <mo>,</mo>
                                    <mo>−</mo>
                                    <mn>1</mn>
                                    <mo>)</mo>
                                </mtd>
                                <mtd>
                                    <mtext>otherwise</mtext>
                                </mtd>
                            </mtr>
                        </mtable>
                    </mrow>
                    <mspace width="2em" />
                    <mi>R</mi>
                    <mo>=</mo>
                    <mi>U</mi>
                    <mi>S</mi>
                    <Tr b="V" />
                </M>
                <p className="text-base-content/70">
                    The paper states it as det(Σ) &lt; 0. The pipeline tests det(U)·det(Vᵀ) instead: since det Σ = det U · det D · det Vᵀ and D is never negative, the two agree, and the
                    pipeline's form still works when Σ is nearly flat and its determinant is close to zero.
                </p>
            </div>
            <Callout>
                It bites with mirrored data (mixing left- and right-handed coordinates is a classic bug) or noisy 3D points that are nearly flat. With clean, truly rotated data, naive and
                Umeyama agree: switch the toggle off.
            </Callout>
        </Step>
    );
};

const StepScale = ({ f }: { f: Fit }) => {
    const [k, setK] = useState(0.5);
    const c = k * f.scale;
    const fitted = f.xc.map((p) => scale(c, apply(f.rotation, p)));
    const v = boxView(Math.max(radius(f.yc), radius(f.xc, 2.2 * f.scale)) * 0.8);
    return (
        <Step n={5} title="Scale, then shift">
            <p className="text-sm">With the rotation fixed, only the scale c is left. The error against c is a plain parabola, and its bottom takes one line of calculus.</p>
            <div className="grid gap-4 lg:grid-cols-2">
                <Figure label="The fit at the scale you chose">
                    <Grid v={v} />
                    <Misses v={v} a={f.yc} b={fitted} />
                    <Cloud v={v} points={f.yc} tone="y" />
                    <Cloud v={v} points={fitted} tone="x" hollow />
                    <Legend items={[{ tone: "y", label: "Y, centred" }, { tone: "x", label: "c·R*·X, centred", hollow: true }]} />
                </Figure>
                <Curve
                    fn={(s) => errorAtScale(f, s)}
                    x0={0}
                    x1={2.3 * f.scale}
                    xTicks={[0, f.scale, 2 * f.scale].map((t) => Number(t.toFixed(2)))}
                    xLabel="scale c you try"
                    yLabel="total error e²"
                    marks={[
                        { at: f.scale, tone: "best", label: `best c = ${num(f.scale)}` },
                        { at: c, tone: "x", label: "you" },
                    ]}
                />
            </div>
            <Slider label="Try scale" value={k} min={0.2} max={2.2} step={0.01} onChange={setK} shown={`c = ${num(c)}`} tone="range-info" />
            <Readout>
                Error at your c {num(errorAtScale(f, c), 3)} · at the best c <span className="text-success font-semibold">{num(f.error, 3)}</span> · shift t = μy − c·R·μx = (
                {num(f.translation[0])}, {num(f.translation[1])})
            </Readout>
            <div className="text-sm">
                <M block>
                    <mi>error</mi>
                    <mo>(</mo>
                    <mi>c</mi>
                    <mo>)</mo>
                    <mo>=</mo>
                    <msubsup>
                        <mi>σ</mi>
                        <mi>y</mi>
                        <mn>2</mn>
                    </msubsup>
                    <mo>−</mo>
                    <mn>2</mn>
                    <mi>c</mi>
                    <mi>tr</mi>
                    <mo>(</mo>
                    <mi>D</mi>
                    <mi>S</mi>
                    <mo>)</mo>
                    <mo>+</mo>
                    <msup>
                        <mi>c</mi>
                        <mn>2</mn>
                    </msup>
                    <msubsup>
                        <mi>σ</mi>
                        <mi>x</mi>
                        <mn>2</mn>
                    </msubsup>
                    <mspace width="1em" />
                    <mo>⇒</mo>
                    <mspace width="1em" />
                    <mi>c</mi>
                    <mo>=</mo>
                    <Frac
                        n={
                            <>
                                <mi>tr</mi>
                                <mo>(</mo>
                                <mi>D</mi>
                                <mi>S</mi>
                                <mo>)</mo>
                            </>
                        }
                        d={
                            <msubsup>
                                <mi>σ</mi>
                                <mi>x</mi>
                                <mn>2</mn>
                            </msubsup>
                        }
                    />
                    <mspace width="2em" />
                    <mi>t</mi>
                    <mo>=</mo>
                    <Sub b="μ" s="y" />
                    <mo>−</mo>
                    <mi>c</mi>
                    <mi>R</mi>
                    <Sub b="μ" s="x" />
                </M>
            </div>
            <Callout>tr(DS) is the total alignment strength: d₁ + d₂, with the weakest one subtracted instead when S flipped it. Divided by how spread out X is, it says how much to blow X up.</Callout>
        </Step>
    );
};

const StepTogether = ({ made, x, y, f }: { made: Made; x: Vec[]; y: Vec[]; f: Fit }) => {
    const [a, setA] = useState(1);
    const moving = x.map((p) => add(scale(f.scale ** a, apply(rot(f.angle * a), p)), scale(a, f.translation)));
    const landed = x.map((p) => add(scale(f.scale, apply(f.rotation, p)), f.translation));
    const v = makeView([...x, ...y, ...landed]);
    const rows: [string, string, string][] = [
        ["Rotation", `${num(made.angleDeg, 1)}°`, `${num(f.angle / DEG, 1)}°`],
        ["Scale c", num(made.scale), num(f.scale)],
        ["Shift x", num(made.tx), num(f.translation[0])],
        ["Shift y", num(made.ty), num(f.translation[1])],
        ["Leftover miss (RMS)", "", num(Math.sqrt(Math.max(0, f.error)), 3)],
    ];
    return (
        <Step n={6} title="Put it together">
            <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                    <Figure label="X turning, growing and sliding onto Y">
                        <Grid v={v} />
                        <Cloud v={v} points={y} tone="y" />
                        <Cloud v={v} points={moving} tone="x" hollow />
                        <Legend items={[{ tone: "y", label: "Y, the target" }, { tone: "x", label: "X, moving", hollow: true }]} />
                    </Figure>
                    <Slider label="X" value={a} min={0} max={1} step={0.01} onChange={setA} shown={a === 1 ? "c·R·X+t" : `${Math.round(a * 100)}%`} />
                </div>
                <div className="space-y-2">
                    <table className="table-sm table tabular-nums">
                        <thead>
                            <tr>
                                <th>Parameter</th>
                                <th className="text-right">You made</th>
                                <th className="text-right">Recovered</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(([name, given, found]) => (
                                <tr key={name}>
                                    <td>{name}</td>
                                    <td className="text-right">{given}</td>
                                    <td className="text-success text-right font-semibold">{found}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <p className="text-base-content/60 text-xs">With no noise the recovery is exact. Raise the noise and the recovered values wander a little: that is the least-squares compromise.</p>
                </div>
            </div>
        </Step>
    );
};

// The pipeline's function, verbatim (splat/pipeline/src/splat_pipeline/align.py).
const PIPELINE_CODE = `def umeyama(source, target):
    count = len(source)
    source_mean, target_mean = source.mean(axis=0), target.mean(axis=0)
    source_centered, target_centered = source - source_mean, target - target_mean
    covariance = target_centered.T @ source_centered / count          # step 2
    u, singular, vt = np.linalg.svd(covariance)                       # step 3
    flip = np.eye(3)
    if np.linalg.det(u) * np.linalg.det(vt) < 0:                      # step 4
        flip[2, 2] = -1.0
    rotation = u @ flip @ vt
    variance = (source_centered**2).sum() / count                     # step 1
    scale = float(np.trace(np.diag(singular) @ flip) / variance)      # step 5
    translation = target_mean - scale * rotation @ source_mean        # step 5
    return scale, rotation, translation`;

const StepCode = () => (
    <Step n={7} title="The whole method in the pipeline's code">
        <ol className="list-inside list-decimal space-y-0.5 text-sm">
            <li>Centre both clouds and measure X's spread σx².</li>
            <li>Cross-covariance Σxy = (1/n) Σ y′x′ᵀ.</li>
            <li>SVD: Σxy = U D Vᵀ.</li>
            <li>Sign guard S, so R is never a mirror.</li>
            <li>R = U S Vᵀ, c = tr(DS) / σx², t = μy − c R μx.</li>
        </ol>
        <div className="mockup-code text-xs">
            {PIPELINE_CODE.split("\n").map((line, i) => (
                <pre key={i} data-prefix={i + 1}>
                    <code>{line}</code>
                </pre>
            ))}
        </div>
        <Callout>
            It needs the points already paired, and one wild outlier can drag a least-squares fit. Pairing is by time stamp here (a frame's COLMAP camera and ARKit's camera at the same moment), and
            the pipeline handles outliers with refitting, below. Eigen's umeyama(), trajectory tools like evo and many ICP loops use the same method.
        </Callout>
    </Step>
);

// From the summary of a real scan ("ARKit capture slower bedroom", 1000000000000-3e112c8b).
const EXAMPLE = { scale: 0.3898, rmseM: 0.03, frames: 189, registered: 238 };

const InSplatStudio = () => (
    <Panel title="The problem">
        <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <div className="space-y-2 text-sm">
                <p>
                    Every ARKit scan ends up with two camera paths for the same walk. COLMAP works its path out from the video alone, in made-up units with no idea which way is up. ARKit
                    measured its path on the phone, in metres, with gravity known. So the pipeline pairs the two positions frame by frame and fits one to the other, with X as COLMAP's camera
                    centres and Y as ARKit's.
                </p>
                <p>
                    The scale c turns COLMAP units into metres, which is why a scan's room size is real; the rotation gives the splat its up direction. A plain least-squares fit trusts every
                    frame, and a few frames where ARKit or COLMAP slipped can drag it, so the pipeline drops frames that miss by more than 2.5 times the median miss and fits again (up to five
                    rounds). It throws the fit away when the leftover miss is more than 6% of the path's size, or when the path is nearly a straight line and the rotation about it is unknowable.
                </p>
            </div>
            <div className="grid grid-cols-2 gap-2 self-start">
                <StatTile fact={{ label: "Scale c", value: `${EXAMPLE.scale} m per unit`, note: "One COLMAP unit is this many metres in the bedroom scan." }} />
                <StatTile fact={{ label: "Leftover miss", value: `${(EXAMPLE.rmseM * 100).toFixed(1)} cm`, note: "RMS distance between the two paths after the fit: the ARKit alignment on a scan's page." }} />
                <StatTile fact={{ label: "Frames kept", value: String(EXAMPLE.frames), note: `Of the frames with both a COLMAP and an ARKit position (COLMAP placed ${EXAMPLE.registered}), after dropping outliers.` }} />
                <StatTile fact={{ label: "Where", value: "align.py", note: "splat/pipeline/src/splat_pipeline/align.py: umeyama() and fit()." }} />
            </div>
        </div>
    </Panel>
);

/** The post's body; PostLayout adds the title, date and tags. */
export const UmeyamaPost = () => {
    const [made, setMade] = useState<Made>(DEFAULT_MADE);
    const x = PATTERN;
    const y = useMemo(() => makeTarget(made), [made]);
    const f = useMemo(() => fit(x, y), [x, y]);
    const set = (key: keyof Made) => (value: number) => setMade({ ...made, [key]: value });

    return (
        <div className="space-y-4">
            <div className="max-w-3xl space-y-3">
                <p>
                    A scan comes back from COLMAP with the right shape and the wrong everything else: no units, a random orientation, the floor at some arbitrary tilt. That is fine for a
                    pretty splat and useless for measuring a room. The phone, though, recorded its own camera path through ARKit, in metres and with gravity known. If the two paths can be
                    lined up, the splat inherits both.
                </p>
                <p>
                    The tool for that is Shinji Umeyama's 1991 paper on least-squares fitting between two point patterns. Before trusting it with every scan I rebuilt it below in 2D, one step
                    at a time with live plots, to see each part work; the maths is the same in 3D, and the last step is the pipeline's actual code.
                </p>
            </div>

            <InSplatStudio />

            <section className="bg-base-100/90 border-base-300 top-0 z-10 -mx-1 border-b px-1 py-2 backdrop-blur lg:sticky">
                <div className="mb-1 flex items-center justify-between">
                    <span className="text-base-content/60 text-xs font-semibold tracking-wide uppercase">Make up some data</span>
                    <button className="btn btn-ghost btn-xs" onClick={() => setMade(DEFAULT_MADE)}>
                        Reset
                    </button>
                </div>
                <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-5">
                    <Slider label="Rotate" value={made.angleDeg} min={-180} max={180} step={1} onChange={set("angleDeg")} shown={`${made.angleDeg}°`} />
                    <Slider label="Scale" value={made.scale} min={0.5} max={2} step={0.05} onChange={set("scale")} shown={num(made.scale)} />
                    <Slider label="Shift x" value={made.tx} min={-8} max={8} step={0.5} onChange={set("tx")} shown={num(made.tx, 1)} />
                    <Slider label="Shift y" value={made.ty} min={-8} max={8} step={0.5} onChange={set("ty")} shown={num(made.ty, 1)} />
                    <Slider label="Noise" value={made.noise} min={0} max={0.6} step={0.05} onChange={set("noise")} shown={num(made.noise)} />
                </div>
            </section>

            <StepGoal x={x} y={y} />
            <StepCentre x={x} y={y} f={f} />
            <StepAngle f={f} />
            <StepSvd f={f} />
            <StepMirror made={made} x={x} />
            <StepScale f={f} />
            <StepTogether made={made} x={x} y={y} f={f} />
            <RealScanPanel />
            <StepCode />
        </div>
    );
};
