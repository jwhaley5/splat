import { ScanCard } from "../scans/ScanCard";
import { scanBadge } from "../scans/format";
import { TrainingChart } from "../scans/TrainingChart";
import type { TrainingPoint } from "../scans/types";
import type { ScanRow } from "../scans/useScans";
import { FactRow, Info, Panel, StateBadge, StatTile } from "../ui/parts";
import { tokens } from "./tokens.generated";

// /design: Splat Studio's shared look. The web examples are the app's real components; the phone examples are
// drawn here from the same tokens, as the phone's components (SplatStudio/src/components) render them.
// ui-ok: btn-primary — the page shows every variant of each control, including the primary one in several places.

const t = tokens.colors;
const d = tokens.derived;

const ROLES: Record<string, string> = {
    "base-100": "Page background",
    "base-200": "Cards and panels",
    "base-300": "Raised areas, borders",
    "base-content": "Text",
    primary: "The one main action per screen",
    secondary: "Secondary brand colour",
    accent: "Brand moments, highlights",
    neutral: "Quiet fills, avatars",
    info: "Busy, in progress",
    success: "Ready, done",
    warning: "Needs a look",
    error: "Failed, destructive",
};

const Section = ({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) => (
    <section className="space-y-3">
        <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {note && <p className="text-base-content/60 text-sm">{note}</p>}
        </div>
        {children}
    </section>
);

const Label = ({ children }: { children: React.ReactNode }) => (
    <div className="text-base-content/60 mb-2 text-xs font-semibold tracking-wide uppercase">{children}</div>
);

// --- Phone components, drawn from the same tokens as SplatStudio/src/components ---

const PhoneButton = ({ title, variant = "primary" }: { title: string; variant?: "primary" | "secondary" | "danger" }) => (
    <div
        className="w-full px-5 py-4 text-center text-base font-semibold"
        style={{
            borderRadius: tokens.radii.box,
            background: variant === "primary" ? `linear-gradient(${d.primaryLight}, ${t.primary})` : variant === "danger" ? t.error : t["base-200"],
            color: variant === "primary" ? t["primary-content"] : variant === "danger" ? t["error-content"] : t["base-content"],
            border: variant === "secondary" ? `1px solid ${d.borderStrong}` : undefined,
            boxShadow: variant === "primary" ? `0 6px 20px ${d.primaryGlow}` : undefined,
        }}
    >
        {title}
    </div>
);

type ChipTone = "ready" | "busy" | "muted" | "danger";

const CHIP: Record<ChipTone, { dot: string; text: string; fill: string }> = {
    ready: { dot: t.success, text: t.success, fill: d.successFill },
    busy: { dot: t.info, text: t.info, fill: d.infoFill },
    muted: { dot: d.textSubtle, text: d.textMuted, fill: d.neutralFill },
    danger: { dot: t.error, text: d.errorLight, fill: d.errorFill },
};

const PhoneChip = ({ label, tone }: { label: string; tone: ChipTone }) => (
    <span className="inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap" style={{ background: CHIP[tone].fill, color: CHIP[tone].text }}>
        <span className="mr-[7px] h-2 w-2 rounded-full" style={{ background: CHIP[tone].dot }} />
        {label}
    </span>
);

// A stand-in for a splat picture. ui-ok: fixed colours on purpose, it stands for a photo in every scheme
const SPLAT = "radial-gradient(circle at 30% 40%, #c98a5a 0, transparent 35%), radial-gradient(circle at 70% 60%, #5a7fc9 0, transparent 40%), radial-gradient(circle at 50% 80%, #7a6a55 0, transparent 45%), #2a2622";

const PhoneFrame = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div className="flex flex-col items-center gap-2">
        <div className="w-full max-w-[17rem] overflow-hidden rounded-[2.25rem] border-4" style={{ background: t["base-100"], borderColor: t["base-300"] }}>
            {children}
        </div>
        <div className="text-base-content/60 text-xs">{title}</div>
    </div>
);

// --- Sample data for the web components ---

const SAMPLE_SCAN: ScanRow = {
    id: "design-sample",
    name: "ARKit capture slower bedroom",
    createdAt: "2026-12-08T00:47:03Z",
    durationSeconds: 388.5,
    state: "ready",
    stage: "done",
    updatedAt: null,
    dimensions: { metric: true, unit: "m", width_m: 4.48, depth_m: 4.19, height_m: 2.77, footprint_m2: 18.8 },
    registeredRatio: 0.992,
    thumbUrl: null,
};

const SAMPLE_CURVE: TrainingPoint[] = [
    { step: 0, loss: 0.2747 },
    ...[20.02, 21.93, 22.57, 22.85, 23.09, 23.13, 23.34, 23.41, 23.41].map((psnr, i) => ({
        step: (i + 1) * 1000,
        loss: [0.0732, 0.1178, 0.0391, 0.0526, 0.047, 0.0318, 0.0517, 0.0446, 0.0403][i],
        val_psnr: psnr,
    })),
];

const STATES: { state: string; tone: ChipTone }[] = [
    { state: "ready", tone: "ready" },
    { state: "processing", tone: "busy" },
    { state: "queued", tone: "busy" },
    { state: "failed", tone: "danger" },
    { state: "not_uploaded", tone: "muted" },
];

export const DesignSystem = () => (
    <div className="space-y-10">
        <header className="space-y-1">
            <h1 className="text-2xl font-bold">Design system</h1>
            <p className="text-base-content/60 max-w-3xl text-sm">
                One scheme for the website and the phone app (Ember: warm charcoal, amber for the main action, teal accent). Values come from{" "}
                <code className="text-base-content">design/tokens.json</code>; <code className="text-base-content">node design/generate.mjs</code> writes them into both
                apps, and the web tests fail if either is out of date or any text drops below 4.5:1 contrast.
            </p>
        </header>

        <Section title="Colours" note="Use the role, not the colour: text-warning, bg-base-200, badge-success. Status colours always come with a label.">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
                {Object.entries(t)
                    .filter(([name]) => !name.endsWith("-content") || name === "base-content")
                    .map(([name, hex]) => (
                        <div key={name} className="bg-base-200 border-base-300 rounded-box flex min-w-0 items-center gap-3 border p-2">
                            <div className="border-base-content/20 h-10 w-10 shrink-0 rounded-[var(--radius-field)] border" style={{ background: hex }} />
                            <div className="min-w-0 text-sm">
                                <div className="truncate font-medium">{name}</div>
                                <div className="text-base-content/60 truncate font-mono text-xs">{hex}</div>
                                <div className="text-base-content/60 truncate text-xs">{ROLES[name]}</div>
                            </div>
                        </div>
                    ))}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <span>Text</span>
                <span className="text-base-content/70">Muted (70%)</span>
                <span className="text-base-content/55">Subtle (55%)</span>
                <span className="text-base-content/40">Hint, not for content (40%)</span>
            </div>
        </Section>

        <Section title="Shape and type" note={`Corners: ${tokens.radii.field} px buttons and inputs, ${tokens.radii.box} px cards, ${tokens.radii.boxLarge} px sheets, pill badges and chips.`}>
            <div className="flex flex-wrap items-end gap-4">
                {[
                    ["Field", tokens.radii.field],
                    ["Card", tokens.radii.box],
                    ["Sheet", tokens.radii.boxLarge],
                ].map(([name, radius]) => (
                    <div key={name} className="text-center text-xs">
                        <div className="bg-base-300 border-base-content/10 mb-1 h-16 w-24 border" style={{ borderRadius: Number(radius) }} />
                        {name} {radius} px
                    </div>
                ))}
                <div className="text-center text-xs">
                    <div className="badge badge-neutral mb-1">Pill</div>
                    <div>Badges</div>
                </div>
            </div>
            <div className="bg-base-200 border-base-300 rounded-box space-y-1 border p-4">
                <div className="text-2xl font-bold">Page title, 24 bold</div>
                <div className="text-lg font-semibold">Section title, 18 semibold</div>
                <div className="text-base-content/60 text-xs font-semibold tracking-wide uppercase">Panel label, 12 caps</div>
                <div className="text-sm">Body text, 14. Numbers line up with tabular figures: <span className="tabular-nums">1,008 px · 23.41 dB</span></div>
                <div className="text-base-content/60 text-xs">Detail, 12 muted</div>
            </div>
        </Section>

        <Section title="Scan states" note="The same colour and words for a scan's state on both apps.">
            <div className="overflow-x-auto">
                <table className="table-sm table">
                    <thead>
                        <tr>
                            <th>State</th>
                            <th>Website badge</th>
                            <th>Phone chip</th>
                        </tr>
                    </thead>
                    <tbody>
                        {STATES.map(({ state, tone }) => {
                            const badge = scanBadge(state);
                            return (
                                <tr key={state}>
                                    <td className="font-mono text-xs">{state}</td>
                                    <td>
                                        <StateBadge state={state} />
                                    </td>
                                    <td>
                                        <PhoneChip label={badge.label} tone={tone} />
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </Section>

        <Section title="Website components" note="The live components from web/src, with sample data.">
            <div className="grid gap-4 lg:grid-cols-3">
                <div className="space-y-4">
                    <div>
                        <Label>Buttons</Label>
                        <div className="flex flex-wrap gap-2">
                            <button className="btn btn-primary">Main action</button>
                            <button className="btn btn-outline">Secondary</button>
                            <button className="btn btn-ghost">Quiet</button>
                            <button className="btn btn-error btn-outline">Delete</button>
                            <button className="btn" disabled>
                                Disabled
                            </button>
                        </div>
                        <p className="text-base-content/60 mt-2 text-xs">One main action per view. Downloads and table actions use btn-xs or btn-sm outline.</p>
                    </div>
                    <div>
                        <Label>Fields</Label>
                        <div className="space-y-2">
                            <input className="input w-full" placeholder="Revision note, e.g. cropped out the whiteboard" />
                            <div className="flex items-center gap-3">
                                <select className="select min-w-0 flex-1" defaultValue="15000">
                                    <option value="5000">5,000 steps</option>
                                    <option value="15000">15,000 steps</option>
                                </select>
                                <label className="label gap-2 text-sm">
                                    <input type="checkbox" className="toggle toggle-primary" defaultChecked />
                                    Use ARKit
                                </label>
                            </div>
                        </div>
                    </div>
                    <div>
                        <Label>Messages</Label>
                        <div className="space-y-2">
                            <div role="alert" className="alert alert-error alert-soft text-sm">
                                <span>Too few frames lined up. Try a slower, steadier scan.</span>
                            </div>
                            <div role="alert" className="alert alert-warning alert-soft text-sm">
                                <span>Below 70% placed: part of the space is missing or soft.</span>
                            </div>
                            <div className="flex items-center gap-3 text-sm">
                                <span className="loading loading-spinner loading-sm" /> Loading
                                <div className="skeleton h-4 w-24" />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="space-y-4">
                    <Label>Scan card (library)</Label>
                    <ScanCard scan={SAMPLE_SCAN} />
                </div>

                <div className="space-y-4">
                    <Label>Quality tiles</Label>
                    <div className="grid grid-cols-2 gap-2">
                        <StatTile fact={{ label: "Frames placed", value: "238 of 240, 99%", note: "Share of the chosen frames COLMAP could place." }} />
                        <StatTile fact={{ label: "Held-out PSNR", value: "23.4 dB", note: "How closely the splat reproduces frames it never trained on." }} />
                        <StatTile fact={{ label: "Frames placed", value: "52%", note: "Below 70%: part of the space is missing or soft.", tone: "warning" }} />
                        <StatTile fact={{ label: "ARKit alignment", value: null }} />
                    </div>
                    <Panel title="Panel with facts">
                        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                            <FactRow fact={{ label: "Focal length found", value: "1,022 px, 70.3° field of view" }} />
                            <FactRow fact={{ label: "Steps", value: "9,000 of 15,000, stopped early", note: "Training ended once held-out PSNR stopped improving." }} />
                            <FactRow fact={{ label: "Final training loss", value: null }} />
                        </dl>
                    </Panel>
                    <p className="text-base-content/60 text-sm">
                        Explanations sit behind an info button
                        <Info text="Hidden until hover or focus, and placed inside its tile or row, so it never widens the page." align="end" />, warnings stay in view.
                    </p>
                </div>
            </div>
            <Panel title="Training curve">
                <TrainingChart curve={SAMPLE_CURVE} />
            </Panel>
        </Section>

        <Section title="Phone components" note="Drawn here from the same tokens as SplatStudio/src/components (Button, StatusChip, ScanCard, MenuScreen). The real ones render natively on the phone.">
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
                <div className="space-y-3">
                    <Label>Buttons</Label>
                    <PhoneButton title="Capture" />
                    <PhoneButton title="Your scans" variant="secondary" />
                    <PhoneButton title="Delete scan" variant="danger" />
                    <p className="text-base-content/60 text-xs">The main action glows; one per screen. Others are outlined.</p>
                </div>
                <div className="space-y-3">
                    <Label>Status chips and scan row</Label>
                    <div className="flex flex-wrap gap-2">
                        {STATES.map(({ state, tone }) => (
                            <PhoneChip key={state} label={scanBadge(state).label} tone={tone} />
                        ))}
                    </div>
                    <div className="flex items-center gap-3.5 border p-3.5" style={{ background: t["base-200"], borderColor: d.border, borderRadius: tokens.radii.boxLarge }}>
                        <div className="h-[72px] w-24 shrink-0" style={{ background: SPLAT, borderRadius: tokens.radii.box }} />
                        <div className="min-w-0 space-y-1.5">
                            <div className="truncate font-semibold">Bedroom</div>
                            <div className="text-xs" style={{ color: d.textMuted }}>
                                Dec 7 · 6:29
                            </div>
                            <PhoneChip label="Splat ready" tone="ready" />
                        </div>
                    </div>
                </div>
                <PhoneFrame title="Menu screen">
                    <div className="h-28" style={{ background: SPLAT }} />
                    <div className="space-y-3 p-5">
                        <div className="text-2xl leading-tight font-bold">Capture your world.</div>
                        <p className="text-sm" style={{ color: d.textMuted }}>
                            Record a slow scan or take photos as you move around your subject.
                        </p>
                        <PhoneButton title="Capture" />
                        <PhoneButton title="Your scans" variant="secondary" />
                        <div className="flex items-center gap-2.5 pt-1">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full text-xs" style={{ background: t.neutral, color: t["neutral-content"] }}>
                                JW
                            </div>
                            <span className="truncate text-[13px]" style={{ color: d.textSubtle }}>
                                Signed in as you@example.com
                            </span>
                        </div>
                    </div>
                </PhoneFrame>
                <PhoneFrame title="Over the camera or a splat">
                    <div className="relative h-80" style={{ background: SPLAT }}>
                        <div className="absolute top-4 left-1/2 -translate-x-1/2 rounded-full border px-3 py-1.5 text-xs font-semibold" style={{ background: d.overlay, borderColor: d.overlayBorder }}>
                            Recording · 0:42
                        </div>
                        <div className="absolute bottom-6 left-1/2 h-16 w-16 -translate-x-1/2 rounded-full p-1" style={{ background: `linear-gradient(135deg, ${t.primary}, ${t.accent})` }}>
                            <div className="h-full w-full rounded-full border-4" style={{ borderColor: t["base-100"], background: t.error }} />
                        </div>
                    </div>
                </PhoneFrame>
            </div>
        </Section>
    </div>
);
