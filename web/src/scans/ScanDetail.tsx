import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { Api } from "../api";
import { FactRow, Info, Panel, StateBadge, StatTile } from "../ui/parts";
import { buildSections, FILE_LABELS, formatBytes, formatSeconds } from "./detail";
import { displayName, formatShortDate } from "./format";
import { superSplatUrl } from "./supersplat";
import { buildTimeline, totalSeconds } from "./timeline";
import { TrainingChart } from "./TrainingChart";
import type { ScanDetails } from "./types";
import { useScanDetails } from "./useScanDetails";

const BackLink = () => (
    <Link to="/" className="btn btn-ghost btn-sm -ml-2">
        ← All scans
    </Link>
);

export const ScanDetail = ({ api, id }: { api: Api; id: string }) => {
    const { state, reload } = useScanDetails(api, id);

    return (
        <div className="space-y-4">
            <BackLink />
            {state.status === "loading" && (
                <div className="space-y-4">
                    <div className="skeleton aspect-video w-full" />
                    <div className="skeleton h-48 w-full" />
                </div>
            )}
            {state.status === "error" && (
                <div role="alert" className="alert alert-error">
                    <span>Could not load this scan. {state.message}</span>
                    <button className="btn btn-sm" onClick={() => void reload()}>
                        Try again
                    </button>
                </div>
            )}
            {state.status === "ready" && <DetailBody details={state.details} />}
        </div>
    );
};

const DetailBody = ({ details }: { details: ScanDetails }) => {
    const { scan, status, summary, files } = details;
    const [previewFailed, setPreviewFailed] = useState(false);
    const now = Date.now();
    const timeline = buildTimeline(status, now);
    const total = totalSeconds(status, now);
    const preview = status.previewUrl ?? scan.thumbUrl;
    const floorPlan = files.find((file) => file.kind === "floorplan");
    const splat = files.find((file) => file.kind === "splat");
    // Quality is what a scan is opened for, so it leads as tiles; the rest packs into columns below.
    const [quality, ...sections] = buildSections(details);

    return (
        <article className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-5">
                <div className="bg-base-300 rounded-box flex aspect-video items-center justify-center overflow-hidden lg:col-span-3">
                    {preview && !previewFailed ? (
                        <img
                            src={preview}
                            alt=""
                            className="h-full w-full object-cover"
                            // The link lasts an hour; hide a stale one rather than show a broken image.
                            onError={() => setPreviewFailed(true)}
                        />
                    ) : (
                        <span className="text-base-content/40 text-sm">No picture yet</span>
                    )}
                </div>
                <div className="flex flex-col gap-4 lg:col-span-2">
                    <header className="space-y-1">
                        <h1 className="text-2xl font-bold">{displayName(scan.name)}</h1>
                        <p className="text-base-content/60 text-sm">{[formatShortDate(scan.createdAt), scan.id].filter(Boolean).join("  ·  ")}</p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            <StateBadge state={status.state} size="md" />
                            {status.message && status.state !== "ready" && <span className="text-base-content/70 text-sm">{status.message}</span>}
                        </div>
                        {status.state === "ready" && splat && (
                            <div className="pt-2">
                                <a className="btn btn-primary btn-sm" href={superSplatUrl(splat.url, splat.name)} target="_blank" rel="noreferrer">
                                    Open in SuperSplat
                                </a>
                            </div>
                        )}
                    </header>
                    <Panel title="Downloads">
                        {files.length === 0 ? (
                            <p className="text-base-content/60 text-sm">Nothing to download yet.</p>
                        ) : (
                            <ul className="divide-base-300 -my-1 divide-y">
                                {files.map((file) => (
                                    <li key={file.kind} className="relative flex items-center justify-between gap-3 py-1.5">
                                        <div className="min-w-0 text-sm">
                                            <span className="font-medium">{FILE_LABELS[file.kind].title}</span>
                                            <Info text={FILE_LABELS[file.kind].note} align="stretch" />
                                            <div className="text-base-content/60 truncate text-xs">
                                                {file.name}  ·  {formatBytes(file.bytes)}
                                            </div>
                                        </div>
                                        <a className="btn btn-xs btn-outline shrink-0" href={file.url} download>
                                            Download
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                </div>
            </div>

            <section aria-label={quality.title} className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                {quality.facts.map((fact) => (
                    <StatTile key={fact.label} fact={fact} />
                ))}
            </section>

            <div className="gap-4 md:columns-2 xl:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid">
                {sections.map((section) => (
                    <Panel key={section.title} title={section.title}>
                        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                            {section.facts.map((fact) => (
                                <FactRow key={fact.label} fact={fact} />
                            ))}
                        </dl>
                    </Panel>
                ))}
                <Panel title="Processing">
                    {timeline.length === 0 ? (
                        <p className="text-base-content/60 text-sm">No timeline recorded for this scan.</p>
                    ) : (
                        <ul className="space-y-1.5 text-sm">
                            {timeline.map((row) => (
                                <li key={row.key} className="flex justify-between gap-3">
                                    <span className={row.status === "failed" ? "text-error" : row.status === "pending" ? "text-base-content/40" : "text-base-content/70"}>
                                        {row.label}
                                        {row.status === "running" && <span className="loading loading-dots loading-xs ml-2 align-middle" />}
                                    </span>
                                    <span className="font-medium tabular-nums">{formatSeconds(row.seconds) ?? ""}</span>
                                </li>
                            ))}
                            {total !== null && (
                                <li className="border-base-300 flex justify-between gap-3 border-t pt-1.5 font-medium">
                                    <span>Upload to finish</span>
                                    <span className="tabular-nums">{formatSeconds(total)}</span>
                                </li>
                            )}
                        </ul>
                    )}
                </Panel>
            </div>

            {floorPlan && (
                <Panel title="Floor plan">
                    {/* The pipeline's drawing from RoomPlan: walls with lengths, doors, windows and furniture, squared to the walls. */}
                    <img src={floorPlan.url} alt="Floor plan of the scanned room from above, with wall lengths, doors and furniture" className="rounded-box bg-base-100 mx-auto w-full max-w-3xl" />
                    <p className="text-base-content/60 text-xs">
                        Measured by Apple's RoomPlan with LiDAR while scanning, in the same space as the splat.
                    </p>
                </Panel>
            )}
            {summary?.curve && summary.curve.length > 1 && (
                <Panel title="Training curve">
                    <TrainingChart curve={summary.curve} />
                </Panel>
            )}
        </article>
    );
};
