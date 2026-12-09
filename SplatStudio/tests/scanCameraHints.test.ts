import { describe, expect, test } from 'bun:test'
import { chooseNotice, trackingHint } from '../src/features/Scans/ScanCamera/hints'

const none = { problem: false, photoStatus: false, trackingText: undefined, sideways: false }

describe('scan camera hint text', () => {
  test('names the tracking problems the owner sees', () => {
    expect(trackingHint('tooDark')).toBe('Too dark. Turn on more lights')
    expect(trackingHint('initializing')).toBe('Hold steady…')
  })

  test('shows nothing for a tracking state that needs no hint', () => {
    expect(trackingHint('normal')).toBeUndefined()
  })
})

describe('the one notice under the controls', () => {
  test('shows nothing when there is nothing to say', () => {
    expect(chooseNotice(none)).toBeNull()
  })

  test('a camera problem wins over every other message', () => {
    expect(chooseNotice({ problem: true, photoStatus: true, trackingText: 'Too dark', sideways: true })).toBe('problem')
  })

  test('tracking wins over the sideways tip, so the two never stack', () => {
    expect(chooseNotice({ ...none, trackingText: 'Hold steady…', sideways: true })).toBe('tracking')
  })

  test('the sideways tip shows when nothing else does', () => {
    expect(chooseNotice({ ...none, sideways: true })).toBe('sideways')
  })

  test('the photo status shows in photo mode, ahead of the tip', () => {
    expect(chooseNotice({ ...none, photoStatus: true, sideways: true })).toBe('photoStatus')
  })
})
