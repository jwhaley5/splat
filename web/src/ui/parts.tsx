import { useNavigate } from "@tanstack/react-router";
import type { Fact } from "../scans/detail";
import { type BadgeTone, scanBadge } from "../scans/format";

// The building blocks of the web client's pages, shared by the scan pages and the /design page.

export const Panel = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section className="card card-border bg-base-200">
        <div className="card-body gap-2 p-4">
            <h2 className="text-base-content/60 text-xs font-semibold tracking-wide uppercase">{title}</h2>
            {children}
        </div>
    </section>
);

/**
 * An explanation on hover or focus, so notes do not take a line each. It is removed from layout while hidden (a faded
 * tooltip still widens the page) and is placed against the nearest `relative` ancestor, the tile or row it explains,
 * so it never reaches past the page's edge.
 */
export const Info = ({ text, align = "end" }: { text: string; align?: "end" | "stretch" }) => (
    <span className="group/info">
        <button type="button" className="text-base-content/40 hover:text-base-content ml-1 cursor-help align-middle text-xs" aria-label={text}>
            ⓘ
        </button>
        <span
            role="tooltip"
            className={`bg-neutral text-neutral-content rounded-field pointer-events-none absolute top-full z-20 mt-1 hidden px-2 py-1 text-xs font-normal shadow-lg group-focus-within/info:block group-hover/info:block ${
                align === "stretch" ? "inset-x-0" : "right-0 w-64 max-w-[80vw]"
            }`}
        >
            {text}
        </span>
    </span>
);

/** A link from a figure to the page that explains it, staying inside the app. */
const LearnMore = ({ fact }: { fact: Fact }) => {
    const navigate = useNavigate();
    // The path comes from the data module, so it is handed over as a built href rather than a typed route path.
    return fact.learnMore && fact.value !== null ? (
        <a
            href={fact.learnMore.href}
            className="link link-secondary ml-2 text-xs"
            onClick={(event) => {
                // A plain click stays in the page; a modified click (new tab) keeps the browser's behaviour.
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
                    return;
                }
                event.preventDefault();
                void navigate({ href: fact.learnMore!.href });
            }}
        >
            {fact.learnMore.label}
        </a>
    ) : null;
};

export const factValue = (fact: Fact) =>
    fact.value === null ? (
        <span className="text-base-content/40">Not recorded</span>
    ) : (
        <span className={fact.tone === "warning" ? "text-warning font-medium" : "font-medium"}>{fact.value}</span>
    );

export const StatTile = ({ fact }: { fact: Fact }) => (
    <div className="card card-border bg-base-200 relative p-3">
        <div className="text-base-content/60 text-xs">
            {fact.label}
            {fact.note && fact.value !== null && fact.tone !== "warning" && <Info text={fact.note} align="stretch" />}
        </div>
        <div className="mt-1 text-lg leading-tight">{factValue(fact)}</div>
        {/* A warning is the point of the figure, so it stays in view. */}
        {fact.tone === "warning" && fact.note && <p className="text-warning mt-1 text-xs">{fact.note}</p>}
        {fact.learnMore && fact.value !== null && (
            <div className="-ml-2 mt-1">
                <LearnMore fact={fact} />
            </div>
        )}
    </div>
);

export const FactRow = ({ fact }: { fact: Fact }) => (
    <>
        <dt className="text-base-content/60">{fact.label}</dt>
        <dd className="relative min-w-0">
            {factValue(fact)}
            {fact.note && fact.value !== null && <Info text={fact.note} />}
            <LearnMore fact={fact} />
        </dd>
    </>
);

// Static class names so Tailwind keeps them. Same mapping as the phone's StatusChip: ready is success, busy is info.
const STATE_TONE: Record<BadgeTone, { badge: string; dot: string }> = {
    ready: { badge: "badge-success", dot: "status-success" },
    busy: { badge: "badge-info", dot: "status-info" },
    // daisyUI's soft neutral is dark on dark; the phone's muted chip is a faint tint of the text colour.
    muted: { badge: "border-transparent bg-base-content/10 text-base-content/70", dot: "bg-base-content/50" },
    danger: { badge: "badge-error", dot: "status-error" },
};

/** A scan's state as a soft tinted pill with a dot, like the phone's status chip. One line, never wraps. */
export const StateBadge = ({ state, size = "sm" }: { state: string; size?: "sm" | "md" }) => {
    const { label, tone } = scanBadge(state);
    return (
        <span className={`badge badge-soft gap-1.5 font-semibold whitespace-nowrap ${size === "sm" ? "badge-sm" : ""} ${STATE_TONE[tone].badge}`}>
            <span className={`status ${STATE_TONE[tone].dot}`} aria-hidden="true" />
            {label}
        </span>
    );
};
