import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { adapter } from './support/adapter'
import { migrateDatabase } from '../src/db/migrate'
import { migrations } from '../src/db/migrations.generated'
import { ScanStore } from '../src/features/Scans/api/ScanStore'
import { discardScan } from '../src/features/Scans/api/discardScan'
import { displayName, listSummary, scanBadge } from '../src/features/Scans/format'
import { parseRoomCounts, roomCountsLine, scanFileExists } from '../src/features/Scans/room'

const openStore = async () => {
  const sqlite = new Database(':memory:')
  await migrateDatabase(adapter(sqlite))
  return { sqlite, scans: new ScanStore(adapter(sqlite)) }
}

describe('migration 0008: scan kind', () => {
  test('upgrading from version 7 keeps every existing scan a splat scan', async () => {
    const sqlite = new Database(':memory:')
    for (const migration of migrations.filter((m) => m.version <= 7)) {
      for (const statement of migration.statements) sqlite.exec(statement)
    }
    sqlite.exec('PRAGMA user_version = 7')
    sqlite.exec(`INSERT INTO scans (id, name, created_at, status, relative_path, duration_seconds, remote_state) VALUES
      ('walked', 'A', '2026-01-01', 'complete', 'Scans/walked.mov', 5, 'ready'),
      ('held', 'B', '2026-01-02', 'complete', 'Scans/held.mov', 5, 'not_uploaded')`)
    await migrateDatabase(adapter(sqlite))
    expect(sqlite.query('SELECT id, kind FROM scans ORDER BY id').all()).toEqual([
      { id: 'held', kind: 'splat' },
      { id: 'walked', kind: 'splat' },
    ])
    expect(sqlite.query('PRAGMA user_version').get()).toEqual({ user_version: 8 })
    sqlite.close()
  })

  test('a kind other than splat or room is refused by the table', async () => {
    const { sqlite } = await openStore()
    expect(() => sqlite.exec("INSERT INTO scans (id, name, created_at, status, relative_path, send_state, kind) VALUES ('x', 'X', '2026-01-01', 'complete', 'Scans/x.mov', 'held', 'video')")).toThrow()
    sqlite.close()
  })
})

describe('room scans in the store', () => {
  test('a saved room is a complete, held room scan with no walk', async () => {
    const { sqlite, scans } = await openStore()
    const created = await scans.createRoom('room-1', 'Room now', '2026-12-08T10:00:00Z')
    expect(created).toMatchObject({ kind: 'room', status: 'complete', send_state: 'held', duration_seconds: null, relative_path: 'Scans/room-1.mov' })
    expect(await scans.get('room-1')).toMatchObject({ kind: 'room', status: 'complete', send_state: 'held', remote_state: 'not_uploaded' })
    sqlite.close()
  })

  test('a walked scan is still a splat scan', async () => {
    const { sqlite, scans } = await openStore()
    await scans.create('walk-1', 'Walk', '2026-12-08T10:00:00Z')
    expect(await scans.get('walk-1')).toMatchObject({ kind: 'splat' })
    sqlite.close()
  })

  test('a room scan id must be plain letters, digits and dashes', async () => {
    const { sqlite, scans } = await openStore()
    await expect(scans.createRoom('../evil', 'Room', '2026-12-08T10:00:00Z')).rejects.toThrow('Invalid scan identifier')
    await expect(scans.createRoom('ok-1', '   ', '2026-12-08T10:00:00Z')).rejects.toThrow('Scan name cannot be empty')
    sqlite.close()
  })

  test('availability asks the room file for a room scan and the video for a splat scan', async () => {
    const { sqlite, scans } = await openStore()
    await scans.createRoom('room-1', 'Room', '2026-12-08T10:00:00Z')
    await scans.create('walk-1', 'Walk', '2026-12-08T10:01:00Z')
    await scans.applyRecordingEvent({ type: 'finished', id: 'walk-1', duration: 5 })
    const fileExists = (path: string, kind: 'splat' | 'room') => (kind === 'room' ? path === 'Scans/room-1.mov' : path === 'Scans/walk-1.mov')
    const listed = await scans.listWithAvailability(fileExists)
    expect(listed.map((scan) => [scan.id, scan.available])).toEqual([
      ['walk-1', true],
      ['room-1', true],
    ])
    sqlite.close()
  })

  test('a held room scan can be discarded like any held scan', async () => {
    const { sqlite, scans } = await openStore()
    await scans.createRoom('room-1', 'Room', '2026-12-08T10:00:00Z')
    const deleted: string[] = []
    await discardScan({ deleteRecording: (path: string) => deleted.push(path) }, scans, { id: 'room-1', relative_path: 'Scans/room-1.mov', send_state: 'held' })
    expect(deleted).toEqual(['Scans/room-1.mov'])
    expect(await scans.get('room-1')).toBeUndefined()
    sqlite.close()
  })
})

describe('which file a scan is judged by', () => {
  const camera = {
    recordingExists: (path: string) => path === 'video',
    roomExists: (path: string) => path === 'room',
  }

  test('a room scan by its room file', () => {
    expect(scanFileExists(camera, 'room', 'room')).toBe(true)
    expect(scanFileExists(camera, 'room', 'video')).toBe(false)
  })

  test('a splat scan by its video', () => {
    expect(scanFileExists(camera, 'splat', 'video')).toBe(true)
    expect(scanFileExists(camera, 'splat', 'room')).toBe(false)
  })
})

describe('room scans in the library and on the scan card', () => {
  const room = { kind: 'room' as const, status: 'complete' as const, send_state: 'held' as const, remote_state: 'not_uploaded' as const }
  const walk = { kind: 'splat' as const, status: 'complete' as const, send_state: 'held' as const, remote_state: 'not_uploaded' as const }

  test('a room scan is not counted as ready to send', () => {
    expect(listSummary([room, walk])).toBe('2 scans  ·  1 ready to send')
    expect(listSummary([room])).toBe('1 scan')
  })

  test('a room scan says it is saved on the phone, or that its file is missing', () => {
    expect(scanBadge(room, true, { state: 'not_uploaded' })).toEqual({ label: 'Saved on this phone', tone: 'muted' })
    expect(scanBadge(room, false, { state: 'not_uploaded' })).toEqual({ label: 'Room file missing', tone: 'danger' })
  })

  test('a room scan gets the "Room" name, and a renamed one keeps its name', () => {
    const created = '2026-12-08T10:00:00Z'
    const date = new Date(created).toLocaleString()
    expect(displayName({ name: `Room ${date}`, created_at: created, kind: 'room' })).toBe('Room')
    expect(displayName({ name: `Scan ${date}`, created_at: created, kind: 'splat' })).toBe('Scan')
    expect(displayName({ name: 'Kitchen', created_at: created, kind: 'room' })).toBe('Kitchen')
  })
})

describe('reading the room counts', () => {
  test('parses the counts the native side reports', () => {
    const counts = parseRoomCounts('{"walls":4,"doors":3,"windows":0,"openings":1,"objects":10,"floors":1}')
    expect(counts).toEqual({ walls: 4, doors: 3, windows: 0, openings: 1, objects: 10, floors: 1 })
  })

  test('is undefined for a missing, unreadable or incomplete report', () => {
    expect(parseRoomCounts(undefined)).toBeUndefined()
    expect(parseRoomCounts('not json')).toBeUndefined()
    expect(parseRoomCounts('{"walls":4}')).toBeUndefined()
    expect(parseRoomCounts('{"walls":"4","doors":0,"windows":0,"openings":0,"objects":0,"floors":0}')).toBeUndefined()
  })

  test('words the counts, with the singular for one', () => {
    const counts = { walls: 4, doors: 1, windows: 0, openings: 0, objects: 1, floors: 1 }
    expect(roomCountsLine(counts)).toBe('4 walls  ·  1 door  ·  0 windows  ·  1 object')
  })
})
