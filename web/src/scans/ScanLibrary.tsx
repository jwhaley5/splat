import type { Api } from "../api";
import { ScanCard } from "./ScanCard";
import { useScans } from "./useScans";

export const ScanLibrary = ({ api }: { api: Api }) => {
    const { state, reload, busy } = useScans(api);

    if (state.status === "loading") {
        return (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {[0, 1, 2].map((key) => (
                    <div key={key} className="skeleton h-72 w-full" />
                ))}
            </div>
        );
    }
    if (state.status === "error") {
        return (
            <div role="alert" className="alert alert-error">
                <span>Could not load your scans. {state.message}</span>
                <button className="btn btn-sm" onClick={() => void reload()}>
                    Try again
                </button>
            </div>
        );
    }
    if (state.scans.length === 0) {
        return (
            <div className="text-base-content/60 py-16 text-center">
                No scans yet. Record one in Splat Studio on your phone and it will show up here.
            </div>
        );
    }
    return (
        <section className="space-y-4">
            <div className="text-base-content/60 flex items-center justify-between text-sm">
                <span>
                    {state.scans.length} {state.scans.length === 1 ? "scan" : "scans"}
                    {busy && "  ·  updating while jobs run"}
                </span>
                <button className="btn btn-ghost btn-sm" onClick={() => void reload()}>
                    Refresh
                </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {state.scans.map((scan) => (
                    <ScanCard key={scan.id} scan={scan} />
                ))}
            </div>
        </section>
    );
};
