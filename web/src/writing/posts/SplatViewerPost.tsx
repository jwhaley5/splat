import { Link } from "@tanstack/react-router";
import { Panel, StatTile } from "@/ui/parts";
import { POST_SLUG } from "@/writing/slugs";
import { OneGaussianFigure, OrderFigure, ProjectionFigure, SortTimer } from "./SplatViewerFigures";

// Post: how the phone draws a trained splat, from the PLY's bytes to blended pixels. The figures run the viewer's
// maths ported to ../splat.ts from app/Modules/SplatView/ios (SplatCloud.swift, SplatRenderer.swift).

// From the bedroom scan's summary (1000000000000-3e112c8b): the splat the phone opens.
const BEDROOM = { gaussians: 515_394, bytes: 121_634_461 };
const FLOATS_PER_GAUSSIAN = 59;

// --- MathML shorthands ---
const M = ({ children, block = false }: { children: React.ReactNode; block?: boolean }) => (
    <math display={block ? "block" : "inline"} className={block ? "my-2 overflow-x-auto overflow-y-hidden py-1" : undefined}>
        {children}
    </math>
);
const T = ({ b }: { b: string }) => (
    <msup>
        <mi>{b}</mi>
        <mi mathvariant="normal">T</mi>
    </msup>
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

const Code = ({ code }: { code: string }) => (
    <div className="mockup-code text-xs">
        {code.split("\n").map((line, i) => (
            <pre key={i} data-prefix={i + 1}>
                <code>{line}</code>
            </pre>
        ))}
    </div>
);

const Path = ({ children }: { children: React.ReactNode }) => <code className="text-base-content/90 break-words">{children}</code>;

/** A link to another site, opened in a new tab. */
const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href} className="link link-secondary" target="_blank" rel="noopener noreferrer">
        {children}
    </a>
);

const InSplatStudio = () => (
    <Panel title="The problem">
        <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <div className="space-y-2 text-sm">
                <p>
                    Training ends with <Path>scene.ply</Path>: a list of Gaussians, each a blurry coloured ellipsoid with a position, a size in three directions, a rotation, an opacity and a
                    colour that shifts with the viewing angle. The bedroom scan has 515,394 of them. The phone has to turn that list into a picture fast enough to walk around in, from any
                    angle, with nothing from the trainer but the file.
                </p>
                <p>
                    The viewer that does it is mine: about 600 lines of Swift and Metal in <Path>app/Modules/SplatView/</Path>. It does four things: decode each Gaussian once, project
                    it to a screen ellipse every frame, shade the ellipse's pixels, and blend them in the right order. Each step below runs the viewer's own formulas, ported to TypeScript for
                    the figures.
                </p>
            </div>
            <div className="grid grid-cols-2 gap-2 self-start">
                <StatTile fact={{ label: "Gaussians", value: BEDROOM.gaussians.toLocaleString("en-US"), note: "In the bedroom scan's splat, after training capped the count near 500,000." }} />
                <StatTile
                    fact={{
                        label: "In the file",
                        value: `${Math.round(BEDROOM.bytes / BEDROOM.gaussians)} bytes each`,
                        note: `${FLOATS_PER_GAUSSIAN} 32-bit floats per Gaussian; ${(BEDROOM.bytes / 1e6).toFixed(1)} MB in all, header included.`,
                    }}
                />
                <StatTile fact={{ label: "On the GPU", value: "64 + 90 bytes", note: "64 for centre, opacity, colour and covariance; 90 for 45 view-dependent colour terms as half floats." }} />
                <StatTile fact={{ label: "Frame rate", value: null, note: "Never measured on a full scan." }} />
            </div>
        </div>
    </Panel>
);

// --- steps ---

const FILE_LAYOUT: { names: string; count: number; stored: string }[] = [
    { names: "x, y, z", count: 3, stored: "Centre, in the scan's frame (metres when aligned to ARKit)" },
    { names: "f_dc_0…2", count: 3, stored: "Base colour, around grey: 0.5 + 0.2821 × value" },
    { names: "f_rest_0…44", count: 45, stored: "Colour that changes with angle: 15 terms for each of red, green, blue" },
    { names: "opacity", count: 1, stored: "A logit: opacity is its sigmoid" },
    { names: "scale_0…2", count: 3, stored: "Natural logs of the three standard deviations" },
    { names: "rot_0…3", count: 4, stored: "A rotation quaternion, w first, not necessarily of length 1" },
];

const StepFile = () => (
    <Step n={1} title="What the file holds, and what the phone keeps">
        <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
            <div className="min-w-0 space-y-2">
                <div className="overflow-x-auto">
                    <table className="table-xs table">
                        <thead>
                            <tr>
                                <th>Properties</th>
                                <th className="text-right">Floats</th>
                                <th>Holds</th>
                            </tr>
                        </thead>
                        <tbody>
                            {FILE_LAYOUT.map((row) => (
                                <tr key={row.names}>
                                    <td className="font-mono whitespace-nowrap">{row.names}</td>
                                    <td className="text-right tabular-nums">{row.count}</td>
                                    <td>{row.stored}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className="text-sm">
                    The odd encodings are the trainer's: it adjusts unconstrained numbers, and a logit or a log can take any value while opacity has to stay in 0 to 1 and a size has to stay
                    positive. So the loader undoes them once, when the file opens, and bakes each Gaussian's shape into a covariance, six numbers that say how far it spreads in each
                    direction:
                </p>
                <M block>
                    <mi>Σ</mi>
                    <mo>=</mo>
                    <mi>R</mi>
                    <mi>S</mi>
                    <T b="S" />
                    <T b="R" />
                </M>
                <p className="text-sm">
                    S holds the three sizes on its diagonal and R is the quaternion's rotation. A Gaussian too faint to change an 8-bit pixel (under 1/255 opacity) is dropped here and never
                    reaches the GPU.
                </p>
            </div>
            <OneGaussianFigure />
        </div>
    </Step>
);

const StepProject = () => (
    <Step n={2} title="From an ellipsoid in the room to an ellipse on the screen">
        <div className="max-w-3xl space-y-2 text-sm">
            <p>
                Every frame, the vertex shader turns each Gaussian's 3D covariance into a 2D one on the screen. A perspective camera bends straight lines into curves, so the exact shadow of
                a Gaussian is not quite a Gaussian. The shader linearises the camera around the Gaussian's centre instead (EWA splatting): J is the projection's slope at that point, W the
                camera's rotation, and the result is a 2D Gaussian with
            </p>
            <M block>
                <mi>Σ</mi>
                <mo>′</mo>
                <mo>=</mo>
                <mi>J</mi>
                <mi>W</mi>
                <mi>Σ</mi>
                <T b="W" />
                <T b="J" />
                <mo>+</mo>
                <mn>0.3</mn>
                <mi>I</mi>
            </M>
            <p>
                The 0.3 px² keeps every splat at least about a pixel wide, so a distant needle still shows instead of flickering between pixels. The ellipse's axes come from the
                eigenvalues of Σ′, and the shader emits one quad per Gaussian reaching three standard deviations along each axis. Below is the same projection one dimension down: seen from above,
                a 2D Gaussian lands on a 1D image line. The bars are 6,000 of its points projected exactly; the line is the shader's answer.
            </p>
        </div>
        <ProjectionFigure />
        <Callout>
            Small or distant Gaussians match closely, which is nearly all of a trained scene. Bring a large one close, or past the edge of the view, and the line drifts from the bars: that is
            the linearisation's error, and why the shader clamps the slope at 1.3 times the view's edge rather than let a Gaussian beside the camera smear across the screen.
        </Callout>
    </Step>
);

const StepBlend = () => (
    <Step n={3} title="Shading the pixels, in the right order">
        <div className="grid gap-x-6 gap-y-2 lg:grid-cols-2">
            <div className="space-y-2 text-sm">
                <p>
                    Inside the quad, the fragment shader works out how many standard deviations d each pixel is from the centre and fades the Gaussian's opacity o with the bell curve:
                </p>
                <M block>
                    <mi>α</mi>
                    <mo>=</mo>
                    <mi>o</mi>
                    <mo>·</mo>
                    <msup>
                        <mi>e</mi>
                        <mrow>
                            <mo>−</mo>
                            <mfrac>
                                <mn>1</mn>
                                <mn>2</mn>
                            </mfrac>
                            <msup>
                                <mi>d</mi>
                                <mn>2</mn>
                            </msup>
                        </mrow>
                    </msup>
                </M>
            </div>
            <div className="space-y-2 text-sm">
                <p>
                    Below 1/255 the pixel is skipped. The GPU then lays it over what is already there: new colour times α, plus the old colour times 1 − α. That only means "in front" if the
                    farther Gaussians were drawn first, so the order matters. The trainer composites front to back with a running transparency instead; both give the same pixel, but the
                    GPU's blend hardware only does the back-to-front form.
                </p>
                <M block>
                <mi>C</mi>
                <mo>←</mo>
                <mi>α</mi>
                <mi>c</mi>
                <mo>+</mo>
                <mo>(</mo>
                <mn>1</mn>
                <mo>−</mo>
                <mi>α</mi>
                <mo>)</mo>
                <mi>C</mi>
                </M>
            </div>
        </div>
        <OrderFigure />
    </Step>
);

const SORT_CODE = `var offset = 0
for bucket in stride(from: buckets - 1, through: 0, by: -1) {
  let size = histogram[bucket]
  histogram[bucket] = offset
  offset += size
}
for index in 0..<count {
  let key = Int(keys[index])
  order[histogram[key]] = UInt32(index)
  histogram[key] += 1
}`;

const StepSort = () => (
    <Step n={4} title="Sorting half a million Gaussians, but not every frame">
        <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2 text-sm">
                <p>
                    Back to front needs the Gaussians sorted by depth, and the order changes whenever the camera moves. A comparison sort of 515,394 numbers is too slow to repeat at frame
                    rate, so the viewer does three things instead.
                </p>
                <ul className="list-inside list-disc space-y-1">
                    <li>
                        <span className="font-medium">A counting sort.</span> Each depth becomes a 16-bit key, one of 65,536 buckets between the camera and the farthest Gaussian. Two passes
                        count the buckets and place each index, in time proportional to the count, with no comparisons.
                    </li>
                    <li>
                        <span className="font-medium">Off the main thread.</span> It runs on a background queue into one of four order buffers, and the GPU keeps drawing the last finished order
                        meanwhile; a buffer a frame is still reading is never reused.
                    </li>
                    <li>
                        <span className="font-medium">Only when it matters.</span> A new sort starts when the camera has moved 1% of its distance to the target or turned about 1.8°. Gaussians
                        far beyond the scene share the last bucket, so one floater cannot squeeze the room into a few keys.
                    </li>
                </ul>
            </div>
            <div className="min-w-0 space-y-3">
                <SortTimer />
                <Code code={SORT_CODE} />
                <p className="text-base-content/60 text-xs">
                    The placing pass from <Path>SplatRenderer.swift</Path>: buckets are walked from farthest to nearest, so each bucket's running offset says where its next index goes.
                </p>
            </div>
        </div>
    </Step>
);

const StepColour = () => (
    <Step n={5} title="Colour that changes with angle">
        <p className="max-w-3xl text-sm">
            A shiny tabletop looks different from each side, so each Gaussian's colour is a small function of direction: spherical harmonics up to degree 3, 16 terms per colour channel,
            the base colour plus the 45 numbers in <Path>f_rest</Path>. The file lists all red terms, then green, then blue; the loader regroups them term by term as half floats, and the
            vertex shader evaluates them for the direction from the camera to each Gaussian, with the same constants the trainer used. That is a post of its own; here it is one line of
            the shader per term.
        </p>
    </Step>
);

const StepLimits = () => (
    <Step n={6} title="What it does not do yet">
        <ul className="list-inside list-disc space-y-1 text-sm">
            <li>
                <span className="font-medium">No frame rate on a full scan.</span> It has not been measured with 500,000 Gaussians.
            </li>
            <li>
                <span className="font-medium">A big file.</span> 122 MB of PLY for one room. The viewer can already read the compressed SPZ format, but the pipeline does not write it yet.
            </li>
            <li>
                <span className="font-medium">A lagging order on a fast turn.</span> The last finished sort is drawn until the next one lands, so a quick swing can briefly blend a few
                Gaussians in the old order.
            </li>
            <li>
                <span className="font-medium">An upper limit.</span> The loader refuses files over 4 million Gaussians, which would not fit a phone's memory while loading.
            </li>
            <li>
                <span className="font-medium">Only on the phone.</span> The web client lists scans and their figures but draws no splat; this post's canvases are the closest it gets.
            </li>
        </ul>
    </Step>
);

const FRAGMENT_CODE = `fragment float4 splat_fragment(VertexOut in [[stage_in]]) {
  float alpha = in.color.a * exp(-0.5 * dot(in.local, in.local));
  if (alpha < 1.0 / 255.0) { discard_fragment(); }
  return float4(in.color.rgb * alpha, alpha);
}
// Blend state: source × 1 + destination × (1 − source alpha), for colour and alpha.
attachment.sourceRGBBlendFactor = .one
attachment.destinationRGBBlendFactor = .oneMinusSourceAlpha`;

const StepCode = () => (
    <Step n={7} title="The pixel, in the viewer's code">
        <p className="max-w-3xl text-sm">
            The whole of step 3 is these lines of <Path>SplatRenderer.swift</Path>. <Path>in.local</Path> is the pixel's position in standard deviations along the ellipse's axes, set
            by the vertex shader at the quad's corners and interpolated across it; the colour leaves already multiplied by α, which is why the blend takes the source as it is.
        </p>
        <Code code={FRAGMENT_CODE} />
    </Step>
);

/** The post's body; PostLayout adds the title, date and tags. */
export const SplatViewerPost = () => (
    <div className="space-y-4">
        <div className="max-w-3xl space-y-3">
            <p>
                The{" "}
                <Link to="/writing/$slug" params={{ slug: POST_SLUG.umeyama }} className="link link-secondary">
                    previous post
                </Link>{" "}
                put a scan into real metres. This one is the other end of the pipeline: the file training writes, and how the phone turns half a million fuzzy ellipsoids
                into a room you can walk around in. There is no mesh and no texture, only Gaussians, each drawn as a soft ellipse and blended over the ones behind it.
            </p>
            <p>
                I wrote the viewer from scratch, so I control the code as far down the stack as I want to for performance. It is a native view in a{" "}
                <A href="https://github.com/margelo/nitro-ui">Nitro UI</A> app: Swift and Metal underneath, declared once in TypeScript, with the bindings generated by Nitro's code
                generator. Running Nitro UI with Nitro modules has been fun so far, and Margelo's packages are worth a look: <A href="https://github.com/margelo/nitro-ui">nitro-ui</A>{" "}
                (the core, renderer, navigation and glass packages this app runs on) and <A href="https://github.com/margelo/nitro-sqlite">nitro-sqlite</A>, with more from the community
                on <A href="https://www.nitro.directory/">nitro.directory</A>.
            </p>
            <p>These are the four things the viewer has to get right, with figures that run its own formulas.</p>
        </div>

        <InSplatStudio />
        <StepFile />
        <StepProject />
        <StepBlend />
        <StepSort />
        <StepColour />
        <StepLimits />
        <StepCode />
    </div>
);
