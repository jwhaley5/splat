import type { Connection } from 'nitro-sqlite'
import type { Database } from 'bun:sqlite'

/** Adapts bun:sqlite to the nitro-sqlite Connection the app uses, so the app's own migration and store code runs. */
export function adapter(sqlite: Database): Connection {
  const executeAsync = async (sql: string, params: unknown[] = []) => {
    const statement = sqlite.query(sql)
    const returnsRows = /^\s*(SELECT|PRAGMA\s+user_version\s*$)/i.test(sql)
    const rows = returnsRows ? statement.all(...params as []) as Record<string, unknown>[] : []
    const rowsAffected = returnsRows ? 0 : statement.run(...params as []).changes
    return { rows: { item: (index: number) => rows[index], _array: rows }, rowsAffected }
  }
  return {
    executeAsync,
    transaction: async (fn: (tx: { executeAsync: typeof executeAsync }) => Promise<unknown>) => {
      sqlite.exec('BEGIN')
      try { const result = await fn({ executeAsync }); sqlite.exec('COMMIT'); return result }
      catch (error) { sqlite.exec('ROLLBACK'); throw error }
    },
  } as unknown as Connection
}
