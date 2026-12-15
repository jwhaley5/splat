import { describe, expect, test } from 'bun:test'
import { parseDimensions, toRoomDimensions } from '../src/features/Scans/library'

// The cloud job writes one of two shapes; a screen reads width, depth and floor area off the metric one without
// checking again, so anything else has to come back as undefined rather than as a half-filled object.

describe('parseDimensions', () => {
  test('reads the metric shape the job writes', () => {
    const text = JSON.stringify({ metric: true, unit: 'm', width_m: 5.1, depth_m: 4.2, height_m: 2.6, footprint_m2: 21.4 })
    expect(parseDimensions(text)).toEqual({ metric: true, unit: 'm', width_m: 5.1, depth_m: 4.2, height_m: 2.6, footprint_m2: 21.4 })
  })

  test('reads the shape without metric sizes', () => {
    const text = JSON.stringify({ metric: false, unit: 'ft', extents: [16.7, 13.8, 8.5] })
    expect(parseDimensions(text)).toEqual({ metric: false, unit: 'ft', extents: [16.7, 13.8, 8.5] })
  })

  test('no text means no size', () => {
    expect(parseDimensions(null)).toBeUndefined()
    expect(parseDimensions('')).toBeUndefined()
  })

  test('text that is not JSON means no size', () => {
    expect(parseDimensions('{')).toBeUndefined()
    expect(parseDimensions('null')).toBeUndefined()
    expect(parseDimensions('[]')).toBeUndefined()
  })

  test('a metric size with a term missing or not a number is rejected', () => {
    expect(parseDimensions(JSON.stringify({ metric: true, unit: 'm', width_m: 5.1, depth_m: 4.2, height_m: 2.6 }))).toBeUndefined()
    expect(parseDimensions(JSON.stringify({ metric: true, unit: 'm', width_m: '5.1', depth_m: 4.2, height_m: 2.6, footprint_m2: 21.4 }))).toBeUndefined()
    expect(parseDimensions(JSON.stringify({ metric: true, unit: 'ft', width_m: 5.1, depth_m: 4.2, height_m: 2.6, footprint_m2: 21.4 }))).toBeUndefined()
    expect(parseDimensions(JSON.stringify({ metric: true, unit: 'm', width_m: 5.1, depth_m: 4.2, height_m: 2.6, footprint_m2: null }))).toBeUndefined()
  })

  test('an extent that is not a number rejects the whole size', () => {
    expect(parseDimensions(JSON.stringify({ metric: false, unit: 'ft', extents: [16.7, 'x'] }))).toBeUndefined()
    expect(parseDimensions(JSON.stringify({ metric: false, unit: 'ft', extents: '16.7' }))).toBeUndefined()
    expect(parseDimensions(JSON.stringify({ metric: false, unit: 3, extents: [16.7] }))).toBeUndefined()
  })

  test('an object with no metric flag means no size', () => {
    expect(parseDimensions('{}')).toBeUndefined()
    expect(parseDimensions(JSON.stringify({ width_m: 5.1 }))).toBeUndefined()
  })
})

// The service's answer is checked with the same rules before it is shown or cached.
describe('toRoomDimensions', () => {
  test('passes a valid size through and drops a partial one', () => {
    const metric = { metric: true, unit: 'm', width_m: 5.1, depth_m: 4.2, height_m: 2.6, footprint_m2: 21.4 }
    expect(toRoomDimensions(metric)).toEqual(metric)
    expect(toRoomDimensions({ metric: true, unit: 'm', width_m: 5.1 })).toBeUndefined()
    expect(toRoomDimensions(null)).toBeUndefined()
    expect(toRoomDimensions(undefined)).toBeUndefined()
  })
})
