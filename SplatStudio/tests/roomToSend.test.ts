import { describe, expect, test } from 'bun:test'
import { roomToSend, waitForRoom } from '../src/features/Scans/api/roomToSend'

const path = 'Scans/1-abc.mov'

const camera = (settle: () => Promise<string>, exists = false) => {
  const calls = { wait: 0, exists: 0 }
  return {
    calls,
    waitForRoom: (relativePath: string) => {
      expect(relativePath).toBe(path)
      calls.wait += 1
      return settle()
    },
    roomExists: () => {
      calls.exists += 1
      return exists
    },
  }
}

const later = (value: string, ms: number) => () => new Promise<string>((resolve) => setTimeout(() => resolve(value), ms))

describe('waiting for the floor-plan room before the upload', () => {
  test('sends the room once the pass saved it and the file is there', async () => {
    const fake = camera(later('saved', 30), true)
    const lines: string[] = []
    expect(await roomToSend(fake, '1-abc', path, (line) => lines.push(line))).toBe(true)
    expect(lines).toEqual(['[upload] 1-abc floor plan room: saved'])
    expect(fake.calls.exists).toBe(1)
  })

  test('does not send a saved pass whose file is missing', async () => {
    expect(await roomToSend(camera(async () => 'saved', false), '1-abc', path, () => {})).toBe(false)
  })

  test('treats a skipped pass like no floor plan: nothing is sent and no file is checked', async () => {
    const fake = camera(later('skipped', 10), true)
    const lines: string[] = []
    expect(await roomToSend(fake, '1-abc', path, (line) => lines.push(line))).toBe(false)
    expect(lines).toEqual(['[upload] 1-abc floor plan room: skipped'])
    expect(fake.calls.exists).toBe(0)
  })

  test('skips the room when the pass could not build or save it', async () => {
    const fake = camera(later('failed', 10), true)
    const lines: string[] = []
    expect(await roomToSend(fake, '1-abc', path, (line) => lines.push(line))).toBe(false)
    expect(lines).toEqual(['[upload] 1-abc floor plan room: failed'])
  })

  test('waits for a running pass however long it takes, rather than giving up', async () => {
    expect(await roomToSend(camera(later('saved', 120), true), '1-abc', path, () => {})).toBe(true)
  })

  test('does not wait when no pass ran for the recording', async () => {
    const fake = camera(async () => 'none')
    const started = Date.now()
    expect(await roomToSend(fake, '1-abc', path, () => {})).toBe(false)
    expect(Date.now() - started).toBeLessThan(100)
    expect(fake.calls.exists).toBe(0)
  })

  test('treats an unknown answer as no room and a native error as failed', async () => {
    expect(await waitForRoom(camera(async () => 'building'), path)).toBe('none')
    expect(await waitForRoom(camera(async () => { throw new Error('Invalid recording path') }), path)).toBe('failed')
  })
})
