import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { adapter } from './support/adapter'
import { migrateDatabase } from '../src/db/migrate'
import { migrations } from '../src/db/migrations.generated'
import { ScanStore } from '../src/features/Scans/api/ScanStore'
import { discardScan } from '../src/features/Scans/api/discardScan'
import { cloudOnlyScan, mergeLibrary } from '../src/features/Scans/library'
import { formatBytes, listSummary, scanBadge, storedBytes } from '../src/features/Scans/format'
import type { CloudScanRow } from '../src/features/Scans/types'

const openStore = async () => {
  const sqlite = new Database(':memory:')
  await migrateDatabase(adapter(sqlite))
  return { sqlite, scans: new ScanStore(adapter(sqlite)) }
}

/** Records a scan to the end, the way the native recorder reports it. The result is complete and held. */
const recorded = async (scans: ScanStore, id: string) => {
  await scans.create(id, id, '2026-12-04T00:00:00Z')
  await scans.applyRecordingEvent({ type: 'finished', id, duration: 5 })
}

const heldLocal = {
  id: 'a',
  name: 'Local',
  created_at: '2026-12-04T00:00:00Z',
  status: 'complete' as const,
  relative_path: 'Scans/a.mov',
  duration_seconds: 5,
  error: null,
  send_state: 'held' as const,
  remote_state: 'not_uploaded' as const,
  remote_stage: null,
  remote_message: null,
  available: true,
}

const cloudRow = (state: string): CloudScanRow => ({
  id: 'a',
  name: 'Cloud',
  created_at: '2026-12-04T00:00:00Z',
  duration_seconds: 5,
  state,
  stage: 'done',
  updated_at: null,
  dimensions: null,
  fetched_at: 'x',
  thumb_url: null,
})

describe('migration 0007: send state', () => {
  test('upgrading from version 6 keeps what each scan meant', async () => {
    const sqlite = new Database(':memory:')
    for (const migration of migrations.filter((m) => m.version <= 6)) {
      for (const statement of migration.statements) sqlite.exec(statement)
    }
    sqlite.exec('PRAGMA user_version = 6')
    sqlite.exec(`INSERT INTO scans (id, name, created_at, status, relative_path, duration_seconds, remote_state) VALUES
      ('recording-row', 'A', '2026-01-01', 'recording', 'Scans/recording-row.mov', NULL, 'not_uploaded'),
      ('never', 'B', '2026-01-02', 'complete', 'Scans/never.mov', 5, 'not_uploaded'),
      ('uploading', 'C', '2026-01-03', 'complete', 'Scans/uploading.mov', 5, 'uploading'),
      ('failed-up', 'D', '2026-01-04', 'complete', 'Scans/failed-up.mov', 5, 'upload_failed'),
      ('queued', 'E', '2026-01-05', 'complete', 'Scans/queued.mov', 5, 'queued'),
      ('ready', 'F', '2026-01-06', 'complete', 'Scans/ready.mov', 5, 'ready')`)
    await migrateDatabase(adapter(sqlite))
    expect(sqlite.query('SELECT id, send_state FROM scans ORDER BY id').all()).toEqual([
      { id: 'failed-up', send_state: 'sending' },
      { id: 'never', send_state: 'held' },
      { id: 'queued', send_state: 'sent' },
      { id: 'ready', send_state: 'sent' },
      { id: 'recording-row', send_state: 'sent' },
      { id: 'uploading', send_state: 'sending' },
    ])
    expect(sqlite.query('PRAGMA user_version').get()).toEqual({ user_version: 8 })
    sqlite.close()
  })
})

describe('send state transitions', () => {
  test('a finished recording is held, and nothing is uploaded', async () => {
    const { sqlite, scans } = await openStore()
    await scans.create('a', 'A', '2026-12-04T00:00:00Z')
    expect(await scans.get('a')).toMatchObject({ status: 'recording', send_state: 'held' })
    await scans.applyRecordingEvent({ type: 'finished', id: 'a', duration: 5 })
    expect(await scans.get('a')).toMatchObject({ status: 'complete', send_state: 'held', remote_state: 'not_uploaded' })
    sqlite.close()
  })

  test('held becomes sending, then sent', async () => {
    const { sqlite, scans } = await openStore()
    await recorded(scans, 'a')
    await scans.setSendState('a', 'held', 'sending')
    expect((await scans.get('a'))!.send_state).toBe('sending')
    await scans.setSendState('a', 'sending', 'sent')
    expect((await scans.get('a'))!.send_state).toBe('sent')
    sqlite.close()
  })

  test('a failed upload stays sending, so reconcile leaves it retryable and not held again', async () => {
    const { sqlite, scans } = await openStore()
    await recorded(scans, 'a')
    await scans.setSendState('a', 'held', 'sending')
    await scans.setRemote('a', 'uploading', 'upload', 'Uploading the scan.')
    await scans.reconcile()
    expect(await scans.get('a')).toMatchObject({ send_state: 'sending', remote_state: 'upload_failed', remote_stage: 'upload' })
    sqlite.close()
  })

  test('a move from the wrong state is refused', async () => {
    const { sqlite, scans } = await openStore()
    await recorded(scans, 'a')
    await expect(scans.setSendState('a', 'sending', 'sent')).rejects.toThrow('Scan send state changed')
    await scans.setSendState('a', 'held', 'sending')
    await expect(scans.setSendState('a', 'held', 'sending')).rejects.toThrow('Scan send state changed')
    await expect(scans.setSendState('missing', 'held', 'sending')).rejects.toThrow('Scan send state changed')
    sqlite.close()
  })

  test('signing in to another account returns a sent scan to held, and leaves a scan mid-send alone', async () => {
    const { sqlite, scans } = await openStore()
    await recorded(scans, 'sent')
    await scans.setSendState('sent', 'held', 'sending')
    await scans.setSendState('sent', 'sending', 'sent')
    await scans.setRemote('sent', 'ready')
    await recorded(scans, 'mid')
    await scans.setSendState('mid', 'held', 'sending')
    await scans.setRemote('mid', 'uploading')
    await scans.forgetCloudAccount()
    expect(await scans.get('sent')).toMatchObject({ send_state: 'held', remote_state: 'not_uploaded' })
    expect(await scans.get('mid')).toMatchObject({ send_state: 'sending', remote_state: 'not_uploaded' })
    sqlite.close()
  })
})

describe('stopping a recording', () => {
  test('two finished recordings are both held and neither is sent', async () => {
    const { sqlite, scans } = await openStore()
    await recorded(scans, 'one')
    await recorded(scans, 'two')
    for (const id of ['one', 'two']) {
      expect(await scans.get(id)).toMatchObject({ status: 'complete', send_state: 'held', remote_state: 'not_uploaded' })
    }
    sqlite.close()
  })

  test('the recorder hook no longer uploads when a recording finishes', () => {
    // A guard: the upload belongs to Send in Review. The store test above shows finishing only holds the scan.
    const source = readFileSync(join(import.meta.dir, '../src/features/Scans/api/useScanRecorder.ts'), 'utf8')
    expect(source).not.toMatch(/uploadScan|sendScan|startUpload/)
    expect(source).toContain('navigation.navigate("Review"')
  })
})

describe('discarding a held scan', () => {
  test('deletes the recording first, then the record and any pending rename', async () => {
    const { sqlite, scans } = await openStore()
    await recorded(scans, 'a')
    await scans.setPendingRename('a', 'Kept name')
    const deleted: string[] = []
    await discardScan({ deleteRecording: (path) => { deleted.push(path) } }, scans, (await scans.get('a'))!)
    expect(deleted).toEqual(['Scans/a.mov'])
    expect(await scans.get('a')).toBeUndefined()
    expect((await scans.pendingRenames()).size).toBe(0)
    sqlite.close()
  })

  test('a failed file delete keeps the scan listed to try again', async () => {
    const { sqlite, scans } = await openStore()
    await recorded(scans, 'a')
    await expect(
      discardScan({ deleteRecording: () => { throw new Error('Recording is still in progress') } }, scans, (await scans.get('a'))!),
    ).rejects.toThrow('Recording is still in progress')
    expect(await scans.get('a')).toMatchObject({ send_state: 'held' })
    sqlite.close()
  })

  test('a scan that was sent is never discarded from the phone', async () => {
    const { sqlite, scans } = await openStore()
    await recorded(scans, 'a')
    await scans.setSendState('a', 'held', 'sending')
    const deleted: string[] = []
    const camera = { deleteRecording: (path: string) => { deleted.push(path) } }
    await expect(discardScan(camera, scans, (await scans.get('a'))!)).rejects.toThrow('Only a scan that was never sent')
    await expect(scans.discardHeld('a')).rejects.toThrow('Only a scan that was never sent')
    expect(deleted).toEqual([])
    expect(await scans.get('a')).toMatchObject({ send_state: 'sending' })
    sqlite.close()
  })
})

describe('library with a held scan', () => {
  test('a held scan never adopts a cloud state, even when the cloud list has the same id', () => {
    const [merged] = mergeLibrary([heldLocal], [cloudRow('ready')])
    expect(merged).toMatchObject({ remote_state: 'not_uploaded', cloudOnly: false, dimensions_json: null })
  })

  test('a sent scan still adopts its cloud state', () => {
    const [merged] = mergeLibrary([{ ...heldLocal, send_state: 'sent' }], [cloudRow('ready')])
    expect(merged).toMatchObject({ remote_state: 'ready' })
  })

  test('a scan recorded elsewhere is sent, so it is never shown as held', () => {
    expect(cloudOnlyScan(cloudRow('ready')).send_state).toBe('sent')
  })
})

describe('list badges and summary', () => {
  test('a held scan says Ready to send, after recording problems and a missing file', () => {
    expect(scanBadge({ status: 'complete', send_state: 'held' }, true, { state: 'not_uploaded' })).toEqual({ label: 'Ready to send', tone: 'busy' })
    expect(scanBadge({ status: 'complete', send_state: 'held' }, false, { state: 'not_uploaded' }).label).toBe('Recording unavailable')
    expect(scanBadge({ status: 'interrupted', send_state: 'held' }, true, { state: 'not_uploaded' }).label).toBe('Interrupted')
  })

  test('a sent scan that never uploaded keeps its old label', () => {
    expect(scanBadge({ status: 'complete', send_state: 'sent' }, true, { state: 'not_uploaded' }).label).toBe('Not uploaded')
  })

  test('the summary counts scans waiting to be sent apart from splats ready', () => {
    const scan = (send_state: 'held' | 'sent', remote_state: string, status = 'complete') => ({ kind: 'splat', status, send_state, remote_state }) as never
    expect(listSummary([
      scan('held', 'not_uploaded'),
      scan('held', 'not_uploaded'),
      scan('sent', 'ready'),
      scan('sent', 'queued'),
    ])).toBe('4 scans  ·  2 ready to send  ·  1 splat ready')
    expect(listSummary([scan('sent', 'ready')])).toBe('1 scan  ·  1 splat ready')
    expect(listSummary([scan('held', 'not_uploaded', 'recording')])).toBe('1 scan')
    expect(listSummary([])).toBe('0 scans')
  })
})

describe('stored sizes', () => {
  test('adds the video, poses, room and lens and treats unreadable input as zero', () => {
    expect(storedBytes('{"video":400000000,"poses":2000000,"room":0,"lens":120}')).toBe(402000120)
    expect(storedBytes(undefined)).toBe(0)
    expect(storedBytes('not json')).toBe(0)
  })

  test('formats sizes in decimal units', () => {
    expect(formatBytes(412_400_000)).toBe('412 MB')
    expect(formatBytes(1_300_000_000)).toBe('1.3 GB')
    expect(formatBytes(900_000)).toBe('900 KB')
  })
})
