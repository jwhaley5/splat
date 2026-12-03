import { open, type Connection, type QueryResultRow } from 'nitro-sqlite'

export type PhotoRow = QueryResultRow & {
  filename: string
  file_created_at: string | null
  indexed_at: string
}

let connection: Connection | undefined
let initialization: Promise<Connection> | undefined

function database(): Promise<Connection> {
  if (!initialization) {
    initialization = (async () => {
      connection ??= open({ name: 'splat-studio.sqlite' })
      const db = connection
      const version = await db.executeAsync<{ user_version: number }>('PRAGMA user_version')
      const current = version.rows.item(0)?.user_version
      if (current === undefined || current > 1) throw new Error('Unsupported photo database version')
      if (current === 0) {
        await db.transaction(async (tx) => {
          await tx.executeAsync(`CREATE TABLE photos (
            filename TEXT PRIMARY KEY NOT NULL,
            file_created_at TEXT,
            indexed_at TEXT NOT NULL,
            captured_at TEXT,
            camera_pose_json TEXT,
            camera_intrinsics_json TEXT
          )`)
          await tx.executeAsync('PRAGMA user_version = 1')
        })
      }
      return db
    })().catch((error) => {
      initialization = undefined
      throw error
    })
  }
  return initialization
}

/** Import discovered files without overwriting future capture/pose metadata. */
export async function syncPhotoLibrary(files: string[]): Promise<PhotoRow[]> {
  const db = await database()
  const indexedAt = new Date().toISOString()
  await db.transaction(async (tx) => {
    for (const file of files) {
      await tx.executeAsync(
        'INSERT OR IGNORE INTO photos (filename, file_created_at, indexed_at) VALUES (?, ?, ?)',
        [file, null, indexedAt],
      )
    }
  })
  const result = await db.executeAsync<PhotoRow>(
    'SELECT filename, file_created_at, indexed_at FROM photos ORDER BY COALESCE(file_created_at, indexed_at) DESC, filename DESC',
  )
  const available = new Set(files)
  return result.rows._array.filter((row) => available.has(row.filename))
}
