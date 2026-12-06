import { database } from "@/db/database";
import { ScanStore } from "./ScanStore";

let store: Promise<ScanStore> | undefined;

export const getScanStore = (): Promise<ScanStore> => {
    store ??= database()
        .then(async (db) => {
            const scans = new ScanStore(db);
            await scans.reconcile();
            return scans;
        })
        .catch((error) => {
            store = undefined;
            throw error;
        });
    return store;
};
