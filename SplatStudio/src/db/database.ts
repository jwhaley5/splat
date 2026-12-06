import { open, type Connection } from "nitro-sqlite";
import { migrateDatabase } from "./migrate";

let connection: Connection | undefined;
let initialization: Promise<Connection> | undefined;

export const database = (): Promise<Connection> => {
    initialization ??= (async () => {
        connection ??= open({ name: "splat-studio.sqlite" });
        await migrateDatabase(connection);
        return connection;
    })().catch((error) => {
        initialization = undefined;
        throw error;
    });
    return initialization;
};
