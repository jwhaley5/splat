import type { QueryResultRow } from "nitro-sqlite";

export type PhotoRow = QueryResultRow & {
    filename: string;
    file_created_at: string | null;
    indexed_at: string;
};
