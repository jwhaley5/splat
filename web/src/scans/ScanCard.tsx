import { useState } from "react";
import {
    displayName,
    formatDimensions,
    formatDuration,
    formatPlaced,
    formatShortDate,
    PARTIAL_SCAN_RATIO,
} from "./format";
import { navigate, scanPath } from "../route";
import { StateBadge } from "../ui/parts";
import type { ScanRow } from "./useScans";


export const ScanCard = ({ scan }: { scan: ScanRow }) => {
    const [thumbFailed, setThumbFailed] = useState(false);
    const details = [formatShortDate(scan.createdAt), formatDuration(scan.durationSeconds)].filter(Boolean);
    const partial = scan.registeredRatio !== null && scan.registeredRatio < PARTIAL_SCAN_RATIO;
    const room = formatDimensions(scan.dimensions);

    return (
        <a
            href={scanPath(scan.id)}
            className="card card-border bg-base-200 hover:border-primary focus-visible:outline-primary shadow-sm transition-colors"
            onClick={(event) => {
                // A plain click stays in the page; a modified click (new tab) keeps the browser's behaviour.
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
                    return;
                }
                event.preventDefault();
                navigate(scanPath(scan.id));
            }}
        >
            {/* ui-ok: the card's top image, the use daisyUI's card figure is made for */}
            <figure className="aspect-[4/3] bg-base-300">
                {scan.thumbUrl && !thumbFailed ? (
                    <img
                        src={scan.thumbUrl}
                        alt=""
                        className="h-full w-full object-cover"
                        loading="lazy"
                        // The link lasts an hour; a stale page shows the placeholder instead of a broken image.
                        onError={() => setThumbFailed(true)}
                    />
                ) : (
                    <span className="text-base-content/40 text-sm">No picture yet</span>
                )}
            </figure>
            <div className="card-body gap-2 p-4">
                <h2 className="card-title truncate text-base" title={scan.name ?? undefined}>
                    {displayName(scan.name)}
                </h2>
                <p className="text-base-content/60 text-sm">{details.join("  ·  ")}</p>
                <div>
                    <StateBadge state={scan.state} />
                </div>
                {scan.message && scan.state !== "ready" && (
                    <p className="text-base-content/70 text-sm">{scan.message}</p>
                )}
                {(scan.registeredRatio !== null || room) && (
                    <ul className="text-base-content/70 space-y-1 text-sm">
                        {scan.registeredRatio !== null && (
                            <li className={partial ? "text-warning" : undefined}>
                                {formatPlaced(scan.registeredRatio)}
                                {partial && ". Part of the space is missing or soft."}
                            </li>
                        )}
                        {room && <li>{room}</li>}
                    </ul>
                )}
            </div>
        </a>
    );
};
