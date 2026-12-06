import type { Connection } from "nitro-sqlite";
import { migrations } from "./migrations.generated";

const latestVersion = migrations[migrations.length - 1]?.version ?? 0;

/** Upgrade one migration at a time, atomically preserving existing records. */
export async function migrateDatabase(db: Connection): Promise<void> {
    const result = await db.executeAsync<{ user_version: number }>(
        "PRAGMA user_version",
    );
    let version = result.rows.item(0)?.user_version;
    if (version === undefined || version > latestVersion)
        throw new Error("Unsupported database version");
    for (const migration of migrations) {
        if (migration.version <= version) continue;
        await db.transaction(async (tx) => {
            for (const statement of migration.statements)
                await tx.executeAsync(statement);
            await tx.executeAsync(`PRAGMA user_version = ${migration.version}`);
        });
        version = migration.version;
    }
}
