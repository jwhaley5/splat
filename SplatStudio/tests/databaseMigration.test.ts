import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import type { Connection } from 'nitro-sqlite'
import { migrateDatabase } from '../src/db/migrate'
import { migrations } from '../src/db/migrations.generated'
import { readMigrations } from '../db/generate'
import { ScanStore } from '../src/features/Scans/api/ScanStore'
import { formatDuration } from '../src/features/Scans/format'

function adapter(sqlite: Database): Connection {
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

describe('scan database migration', () => {
  test('creates a fresh database and retains the schema on repeat', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    await migrateDatabase(db)
    expect(sqlite.query('PRAGMA user_version').get()).toEqual({ user_version: 3 })
    expect(sqlite.query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()).toEqual([{ name: 'photos' }, { name: 'scans' }])
    sqlite.close()
  })

  test('upgrades v1 without losing photos', async () => {
    const sqlite = new Database(':memory:')
    sqlite.exec("CREATE TABLE photos (filename TEXT PRIMARY KEY, indexed_at TEXT NOT NULL); INSERT INTO photos VALUES ('existing.jpg', 'date'); PRAGMA user_version=1")
    await migrateDatabase(adapter(sqlite))
    expect(sqlite.query('SELECT filename FROM photos').get()).toEqual({ filename: 'existing.jpg' })
    expect(sqlite.query('PRAGMA user_version').get()).toEqual({ user_version: 3 })
    sqlite.close()
  })

  test('persists scan names and enforces state transitions', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    const scans = new ScanStore(db)
    await scans.create('scan-1', '  Vase  ', '2026-01-01T00:00:00Z')
    await scans.rename('scan-1', 'Pot')
    await expect(scans.transition('scan-1', 'recording', 'complete', 2)).rejects.toThrow()
    await scans.transition('scan-1', 'recording', 'finalizing')
    await scans.transition('scan-1', 'finalizing', 'complete', 2)
    expect((await scans.list())[0]).toMatchObject({ name: 'Pot', status: 'complete', duration_seconds: 2 })
    sqlite.close()
  })

  test('reconciles unfinished scans without modifying completed scans', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    const scans = new ScanStore(db)
    await scans.create('scan-1', 'One', '2026-01-01')
    await scans.create('scan-2', 'Two', '2026-01-02')
    await scans.transition('scan-2', 'recording', 'finalizing')
    await scans.transition('scan-2', 'finalizing', 'complete', 1)
    await scans.reconcile()
    expect((await scans.list()).map((scan) => scan.status)).toEqual(['complete', 'interrupted'])
    expect((await scans.listWithAvailability(() => false)).map((scan) => scan.available)).toEqual([false, false])
    expect((await scans.listWithAvailability(() => true)).map((scan) => scan.available)).toEqual([true, false])
    sqlite.close()
  })

  test('applies native recording events to a scan', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    const scans = new ScanStore(db)
    for (const id of ['done', 'cut', 'bad', 'start']) await scans.create(id, id, '2026-01-01')
    await scans.applyRecordingEvent({ type: 'started', id: 'start' })
    await scans.applyRecordingEvent({ type: 'finished', id: 'done', duration: 3 })
    await scans.applyRecordingEvent({ type: 'interrupted', id: 'cut', message: 'Recording interrupted.' })
    await scans.applyRecordingEvent({ type: 'failed', id: 'bad' })
    expect(await scans.get('start')).toMatchObject({ status: 'recording' })
    expect(await scans.get('done')).toMatchObject({ status: 'complete', duration_seconds: 3 })
    expect(await scans.get('cut')).toMatchObject({ status: 'interrupted', error: 'Recording interrupted.' })
    expect(await scans.get('bad')).toMatchObject({ status: 'failed', error: 'Recording failed.' })
    await expect(scans.applyRecordingEvent({ type: 'finished', id: 'done', duration: 3 })).rejects.toThrow()
    await expect(scans.applyRecordingEvent({ type: 'failed', id: 'missing' })).rejects.toThrow('Scan not found')
    sqlite.close()
  })

  test('marks a scan that never started recording as failed', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    const scans = new ScanStore(db)
    await scans.create('scan-1', 'One', '2026-01-01')
    await scans.markFailed('scan-1', new Error('No camera'))
    expect(await scans.get('scan-1')).toMatchObject({ status: 'failed', error: 'Error: No camera' })
    sqlite.close()
  })

  test('stores the cloud state separately from the recording status', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    const scans = new ScanStore(db)
    await scans.create('scan-1', 'One', '2026-01-01')
    expect(await scans.get('scan-1')).toMatchObject({ remote_state: 'not_uploaded', remote_stage: null })
    await scans.setRemote('scan-1', 'processing', 'train', 'Training the splat.')
    expect(await scans.get('scan-1')).toMatchObject({ status: 'recording', remote_state: 'processing', remote_stage: 'train', remote_message: 'Training the splat.' })
    await expect(scans.setRemote('missing', 'ready')).rejects.toThrow('Scan not found')
    sqlite.close()
  })

  test('rejects a database newer than the last migration', async () => {
    const sqlite = new Database(':memory:')
    sqlite.exec('PRAGMA user_version = 99')
    await expect(migrateDatabase(adapter(sqlite))).rejects.toThrow('Unsupported database version')
    sqlite.close()
  })
})

describe('SQL migration files', () => {
  test('generated module matches db/migrations/*.sql', async () => {
    expect(migrations).toEqual(await readMigrations())
  })

  test('authored SQL files create the schema', async () => {
    const sqlite = new Database(':memory:')
    for (const migration of await readMigrations()) {
      for (const statement of migration.statements) sqlite.exec(statement)
    }
    expect(sqlite.query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()).toEqual([{ name: 'photos' }, { name: 'scans' }])
    sqlite.close()
  })
})

describe('scan formatting', () => {
  test('formats durations as minutes and seconds', () => {
    expect(formatDuration(null)).toBe('')
    expect(formatDuration(-3)).toBe('0:00')
    expect(formatDuration(9.6)).toBe('0:10')
    expect(formatDuration(125)).toBe('2:05')
  })
})
