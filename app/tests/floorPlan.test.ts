import { describe, expect, test } from 'bun:test'
import { canMapFloorPlan, offersFloorPlan, onFloorPlanEnd, recordingPath } from '../src/features/Scans/api/floorPlan'
import type { RecordingEvent } from '../src/features/Scans/types'

const finished = (floorPlanRequested?: boolean): RecordingEvent => ({ type: 'finished', id: 'a', duration: 5, floorPlanRequested })

describe('when a finished walk is offered a floor-plan pass', () => {
  test('offered when the floor plan was on for that walk and this phone can map one', () => {
    expect(offersFloorPlan(finished(true), true)).toBe(true)
  })

  test('not offered when the floor plan was off for that walk', () => {
    expect(offersFloorPlan(finished(false), true)).toBe(false)
    expect(offersFloorPlan(finished(undefined), true)).toBe(false)
  })

  test('not offered on a phone without LiDAR, even if the walk asked for it', () => {
    expect(offersFloorPlan(finished(true), false)).toBe(false)
  })

  test('not offered for anything but a finished walk', () => {
    expect(offersFloorPlan({ type: 'interrupted', id: 'a', floorPlanRequested: true } as RecordingEvent, true)).toBe(false)
    expect(offersFloorPlan({ type: 'failed', id: 'a', floorPlanRequested: true } as RecordingEvent, true)).toBe(false)
  })
})

describe('routing a floor-plan pass outcome to Review', () => {
  const event = (type: string, id = 'a') => JSON.stringify({ type, id })

  test('the first outcome for the scan leaves, and later ones do not', () => {
    const outcomes: string[] = []
    const onEvent = onFloorPlanEnd('a', (received) => outcomes.push(received.type))
    onEvent(event('roomSkipped'))
    onEvent(event('roomSaved'))
    expect(outcomes).toEqual(['roomSkipped'])
  })

  test('an outcome for another scan is ignored and does not end this one', () => {
    const outcomes: string[] = []
    const onEvent = onFloorPlanEnd('a', (received) => outcomes.push(received.type))
    onEvent(event('roomSaved', 'other'))
    expect(outcomes).toEqual([])
    onEvent(event('roomFailed'))
    expect(outcomes).toEqual(['roomFailed'])
  })

  test('a malformed event is ignored without ending the pass', () => {
    const outcomes: string[] = []
    const onEvent = onFloorPlanEnd('a', (received) => outcomes.push(received.type))
    onEvent('{not json')
    expect(outcomes).toEqual([])
    onEvent(event('roomSaved'))
    expect(outcomes).toEqual(['roomSaved'])
  })

  test('each pass has its own handler, so a new pass is not swallowed by an earlier one', () => {
    const first: string[] = []
    const second: string[] = []
    onFloorPlanEnd('a', (received) => first.push(received.type))(event('roomSaved'))
    onFloorPlanEnd('a', (received) => second.push(received.type))(event('roomSkipped'))
    expect(first).toEqual(['roomSaved'])
    expect(second).toEqual(['roomSkipped'])
  })

  test('the message from native comes through with the outcome', () => {
    let seen: unknown
    onFloorPlanEnd('a', (received) => { seen = received })(JSON.stringify({ type: 'roomFailed', id: 'a', message: 'Could not save the room' }))
    expect(seen).toEqual({ type: 'roomFailed', id: 'a', message: 'Could not save the room' })
  })
})

describe('whether a held scan can be mapped', () => {
  const camera = (available: boolean, canMap: boolean | (() => boolean)) => ({
    floorPlanAvailable: () => available,
    floorPlanCanMap: () => (typeof canMap === 'function' ? canMap() : canMap),
  })

  test('yes when this phone has LiDAR and the walk is still in this camera session', () => {
    expect(canMapFloorPlan(camera(true, true), 'Scans/a.mov')).toBe(true)
  })

  test('no when the walk belongs to an earlier camera session', () => {
    expect(canMapFloorPlan(camera(true, false), 'Scans/a.mov')).toBe(false)
  })

  test('no without LiDAR, and the session is not asked', () => {
    let asked = false
    expect(canMapFloorPlan(camera(false, () => { asked = true; return true }), 'Scans/a.mov')).toBe(false)
    expect(asked).toBe(false)
  })

  test('no when the native question fails', () => {
    expect(canMapFloorPlan({ floorPlanAvailable: () => true, floorPlanCanMap: () => { throw new Error('gone') } }, 'Scans/a.mov')).toBe(false)
  })
})

describe('the recording path the native side saves a scan under', () => {
  test('is Scans/<id>.mov', () => {
    expect(recordingPath('1000000000000-945c2282')).toBe('Scans/1000000000000-945c2282.mov')
  })
})
