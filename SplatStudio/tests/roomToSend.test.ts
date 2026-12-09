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

describe('waiting for the floor plan room before the upload', () => {
  test('sends the room once RoomPlan saves it a few seconds after the recording', async () => {
    const fake = camera(later('saved', 30))
    const lines: string[] = []
    expect(await roomToSend(fake, '1-abc', path, 1000, (line) => lines.push(line))).toBe(true)
    expect(lines).toEqual(['[upload] 1-abc floor plan room: saved'])
    expect(fake.calls.exists).toBe(0)
  })

  test('skips the room when RoomPlan could not build or save it', async () => {
    const fake = camera(later('failed', 10), true)
    const lines: string[] = []
    expect(await roomToSend(fake, '1-abc', path, 1000, (line) => lines.push(line))).toBe(false)
    expect(lines).toEqual(['[upload] 1-abc floor plan room: failed'])
  })

  test('gives up after the timeout and uses the file only if it landed', async () => {
    const lines: string[] = []
    const started = Date.now()
    expect(await roomToSend(camera(later('saved', 500)), '1-abc', path, 40, (line) => lines.push(line))).toBe(false)
    expect(Date.now() - started).toBeLessThan(400)
    expect(await roomToSend(camera(later('saved', 500), true), '1-abc', path, 40, (line) => lines.push(line))).toBe(true)
    expect(lines).toEqual([
      '[upload] 1-abc floor plan room: timeout, file missing',
      '[upload] 1-abc floor plan room: timeout, file found',
    ])
  })

  test('does not wait when the recording was made without the floor plan', async () => {
    const fake = camera(async () => 'none')
    const started = Date.now()
    // The real timeout: the answer must come from native at once, not from the timer.
    expect(await roomToSend(fake, '1-abc', path, undefined, () => {})).toBe(false)
    expect(Date.now() - started).toBeLessThan(100)
    expect(fake.calls.exists).toBe(0)
  })

  test('treats an unknown answer as no room and a native error as failed', async () => {
    expect(await waitForRoom(camera(async () => 'building'), path, 100)).toBe('none')
    expect(await waitForRoom(camera(async () => { throw new Error('Invalid recording path') }), path, 100)).toBe('failed')
  })
})
