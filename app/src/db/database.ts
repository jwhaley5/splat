import { NitroSQLite, open, type Connection } from "nitro-sqlite";
import { migrateDatabase } from "./migrate";

const NAME = "splat-studio.sqlite";

let connection: Connection | undefined;
let initialization: Promise<Connection> | undefined;

/**
 * Opens the database. After a JavaScript reload (as in development) the native side still holds the connection the
 * previous run opened, and opening it again fails with "already open". Close that one and open afresh.
 */
const openDatabase = (): Connection => {
    try {
        return open({ name: NAME });
    } catch (error) {
        if (!String(error).includes("already open")) {
            throw error;
        }
        NitroSQLite.native.close(NAME);
        return open({ name: NAME });
    }
};

export const database = (): Promise<Connection> => {
    initialization ??= (async () => {
        connection ??= openDatabase();
        await migrateDatabase(connection);
        return connection;
    })().catch((error) => {
        initialization = undefined;
        throw error;
    });
    return initialization;
};
