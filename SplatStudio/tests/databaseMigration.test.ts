import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import type { Connection } from 'nitro-sqlite'
import { migrateDatabase } from '../src/db/migrate'
import { migrations } from '../src/db/migrations.generated'
import { readMigrations } from '../db/generate'
import { ScanStore } from '../src/features/Scans/api/ScanStore'
import { renameScan } from '../src/features/Scans/api/renameScan'
import { displayName, formatDuration, formatElapsed, formatShortDate, scanBadge } from '../src/features/Scans/format'
import { buildTimeline, totalSeconds } from '../src/features/Scans/timeline'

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
    expect(sqlite.query('PRAGMA user_version').get()).toEqual({ user_version: 4 })
    expect(sqlite.query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()).toEqual([{ name: 'cloud_scans' }, { name: 'photos' }, { name: 'scans' }])
    sqlite.close()
  })

  test('upgrades v1 without losing photos', async () => {
    const sqlite = new Database(':memory:')
    sqlite.exec("CREATE TABLE photos (filename TEXT PRIMARY KEY, indexed_at TEXT NOT NULL); INSERT INTO photos VALUES ('existing.jpg', 'date'); PRAGMA user_version=1")
    await migrateDatabase(adapter(sqlite))
    expect(sqlite.query('SELECT filename FROM photos').get()).toEqual({ filename: 'existing.jpg' })
    expect(sqlite.query('PRAGMA user_version').get()).toEqual({ user_version: 4 })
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

  test('reconcile makes an upload left unfinished retryable', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    const scans = new ScanStore(db)
    await scans.create('a', 'A', '2026-01-01')
    await scans.create('b', 'B', '2026-01-02')
    await scans.setRemote('a', 'uploading', 'upload', 'Uploading the scan.')
    await scans.setRemote('b', 'queued', 'queued', 'Waiting for a GPU.')
    await scans.reconcile()
    expect(await scans.get('a')).toMatchObject({ remote_state: 'upload_failed', remote_stage: 'upload' })
    expect(await scans.get('b')).toMatchObject({ remote_state: 'queued' })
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
    expect(sqlite.query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()).toEqual([{ name: 'cloud_scans' }, { name: 'photos' }, { name: 'scans' }])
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

describe('processing timeline', () => {
  const at = (seconds: number) => new Date(Date.UTC(2026, 11, 6, 6, 0, seconds)).toISOString()

  test('formats elapsed time', () => {
    expect(formatElapsed(45)).toBe('45s')
    expect(formatElapsed(125)).toBe('2m 05s')
    expect(formatElapsed(3720)).toBe('1h 02m')
  })

  test('shows the queue as running before the job writes a status', () => {
    const now = Date.UTC(2026, 11, 6, 6, 0, 30)
    const rows = buildTimeline({ state: 'queued', uploadedAt: at(0) }, now)
    expect(rows).toEqual([{ key: 'queue', label: 'Waiting for a GPU', status: 'running', seconds: 30 }])
  })

  test('times each stage and marks the rest pending while processing', () => {
    const now = Date.UTC(2026, 11, 6, 6, 5, 0)
    const rows = buildTimeline(
      {
        state: 'processing',
        uploadedAt: at(0),
        stages: [
          { stage: 'download', startedAt: at(120), endedAt: at(135) },
          { stage: 'frames', startedAt: at(135), endedAt: at(200) },
          { stage: 'colmap', startedAt: at(200), endedAt: null },
        ],
      },
      now,
    )
    expect(rows.map((row) => [row.key, row.status, row.seconds])).toEqual([
      ['queue', 'done', 120],
      ['download', 'done', 15],
      ['frames', 'done', 65],
      ['colmap', 'running', 100],
      ['train', 'pending', null],
      ['upload', 'pending', null],
    ])
  })

  test('marks the failed stage and stops the total at the end', () => {
    const view = {
      state: 'failed' as const,
      uploadedAt: at(0),
      stages: [{ stage: 'colmap', startedAt: at(100), endedAt: at(160), failed: true }],
    }
    const now = Date.UTC(2026, 11, 6, 7, 0, 0)
    expect(buildTimeline(view, now).map((row) => row.status)).toEqual(['done', 'failed'])
    expect(totalSeconds(view, now)).toBe(160)
  })
})

describe('scan list display', () => {
  test('formats a short date and time', () => {
    expect(formatShortDate(new Date(2026, 11, 6, 0, 52).toISOString())).toBe('Dec 6, 12:52 AM')
    expect(formatShortDate(new Date(2026, 11, 5, 23, 37).toISOString())).toBe('Dec 5, 11:37 PM')
    expect(formatShortDate(new Date(2026, 0, 2, 12, 5).toISOString())).toBe('Jan 2, 12:05 PM')
  })

  test('hides the default name because the date shows below it', () => {
    const created_at = new Date(2026, 11, 6, 0, 52, 22).toISOString()
    expect(displayName({ name: `Scan ${new Date(created_at).toLocaleString()}`, created_at })).toBe('Scan')
    expect(displayName({ name: 'Living room', created_at })).toBe('Living room')
  })

  test('shows recording problems before cloud state', () => {
    const remote = { state: 'ready' as const }
    expect(scanBadge({ status: 'interrupted' }, true, remote).label).toBe('Interrupted')
    expect(scanBadge({ status: 'complete' }, false, remote).label).toBe('Recording unavailable')
    expect(scanBadge({ status: 'complete' }, true, remote)).toEqual({ label: 'Splat ready', tone: 'ready' })
    expect(scanBadge({ status: 'complete' }, true, { state: 'queued' }).label).toBe('Waiting for a GPU')
    expect(scanBadge({ status: 'complete' }, true, { state: 'upload_failed' }).tone).toBe('danger')
  })

  test('replaces the saved cloud list as a whole and reads it back', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    const scans = new ScanStore(db)
    const dims = { metric: true, unit: 'm', width_m: 5.1, depth_m: 4, height_m: 2.5, footprint_m2: 20.4 }
    await scans.replaceCloud(
      [
        { id: 'a', name: 'Kitchen', createdAt: '2026-12-05T10:00:00Z', durationSeconds: 61, state: 'ready', stage: 'done', updatedAt: '2026-12-05T11:00:00Z', dimensions: dims as never },
        { id: 'b', name: null, createdAt: null, durationSeconds: null, state: 'processing', stage: 'colmap', updatedAt: null, dimensions: null },
      ],
      '2026-12-06T00:00:00Z',
    )
    const rows = await scans.listCloud()
    expect(rows.map((row) => row.id)).toEqual(['b', 'a'])
    expect(rows[0]).toMatchObject({ name: 'Scan', created_at: '2026-12-06T00:00:00Z', state: 'processing' })
    expect(JSON.parse((await scans.getCloud('a'))!.dimensions!)).toMatchObject({ width_m: 5.1 })
    await scans.replaceCloud([], '2026-12-06T01:00:00Z')
    expect(await scans.listCloud()).toEqual([])
    sqlite.close()
  })

  test('the library shows a scan once and adds scans recorded elsewhere', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    const scans = new ScanStore(db)
    await scans.create('here', 'Local name', '2026-12-04T00:00:00Z')
    await scans.transition('here', 'recording', 'finalizing')
    await scans.transition('here', 'finalizing', 'complete', 5)
    await scans.replaceCloud(
      [
        { id: 'here', name: 'Renamed elsewhere', createdAt: '2026-12-04T00:00:00Z', durationSeconds: 5, state: 'ready', stage: 'done', updatedAt: null, dimensions: null },
        { id: 'there', name: 'Other phone', createdAt: '2026-12-05T00:00:00Z', durationSeconds: 9, state: 'processing', stage: 'train', updatedAt: null, dimensions: null },
      ],
      '2026-12-06T00:00:00Z',
    )
    const library = await scans.listLibrary(() => true)
    expect(library.map((scan) => [scan.id, scan.cloudOnly, scan.name])).toEqual([
      ['there', true, 'Other phone'],
      ['here', false, 'Renamed elsewhere'],
    ])
    expect(library[1]).toMatchObject({ available: true, remote_state: 'ready' })
    expect(library[0]).toMatchObject({ available: false, remote_state: 'processing', status: 'complete' })
    sqlite.close()
  })

  test('renaming keeps the name on the device when the service cannot be reached', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    const scans = new ScanStore(db)
    await scans.create('up', 'First', '2026-12-04T00:00:00Z')
    await scans.setRemote('up', 'ready')
    const sent: string[] = []
    const ok = async (_id: string, name: string) => { sent.push(name) }
    const down = async () => { throw new Error('offline') }

    expect(await renameScan(scans, ok, { id: 'up', cloudOnly: false, remote_state: 'ready' }, '  Second  ')).toEqual({ synced: true })
    expect(sent).toEqual(['Second'])
    expect((await scans.get('up'))!.name).toBe('Second')

    expect(await renameScan(scans, down, { id: 'up', cloudOnly: false, remote_state: 'ready' }, 'Third')).toEqual({ synced: false })
    expect((await scans.get('up'))!.name).toBe('Third')

    await scans.create('never', 'Draft', '2026-12-04T00:00:00Z')
    expect(await renameScan(scans, down, { id: 'never', cloudOnly: false, remote_state: 'not_uploaded' }, 'Kept')).toEqual({ synced: true })
    expect((await scans.get('never'))!.name).toBe('Kept')
    sqlite.close()
  })

  test('renaming a scan recorded elsewhere changes only the saved cloud copy and the service', async () => {
    const sqlite = new Database(':memory:')
    const db = adapter(sqlite)
    await migrateDatabase(db)
    const scans = new ScanStore(db)
    await scans.replaceCloud([{ id: 'there', name: 'Old', createdAt: '2026-12-05T00:00:00Z', durationSeconds: 9, state: 'ready', stage: 'done', updatedAt: null, dimensions: null }], '2026-12-06T00:00:00Z')
    const sent: string[] = []
    const outcome = await renameScan(scans, async (_id, name) => { sent.push(name) }, { id: 'there', cloudOnly: true, remote_state: 'ready' }, 'New')
    expect(outcome).toEqual({ synced: true })
    expect(sent).toEqual(['New'])
    expect((await scans.getCloud('there'))!.name).toBe('New')
    expect(await scans.get('there')).toBeUndefined()
    sqlite.close()
  })
})
