import { database } from "@/db/database";
import type { PhotoRow } from "../types";

export const syncPhotoLibrary = async (
    files: string[],
): Promise<PhotoRow[]> => {
    const db = await database();
    const indexedAt = new Date().toISOString();
    await db.transaction(async (tx) => {
        for (const file of files) {
            await tx.executeAsync(
                "INSERT OR IGNORE INTO photos (filename, file_created_at, indexed_at) VALUES (?, ?, ?)",
                [file, null, indexedAt],
            );
        }
    });
    const result = await db.executeAsync<PhotoRow>(
        "SELECT filename, file_created_at, indexed_at FROM photos ORDER BY COALESCE(file_created_at, indexed_at) DESC, filename DESC",
    );
    const available = new Set(files);
    return result.rows._array.filter((row) => available.has(row.filename));
};
