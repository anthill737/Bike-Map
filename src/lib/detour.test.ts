import { describe, it, expect } from 'vitest'
import { pushDetourSnapshot, popDetourSnapshot, peekDetourBase, formatDetourSummary } from './detour'
import type { RouteResult } from './graphhopper'

const R0: RouteResult = { coordinates: [], distanceMeters: 10000, durationMs: 1800000, ascentMeters: 0 }
const R1: RouteResult = { coordinates: [], distanceMeters: 11600, durationMs: 1900000, ascentMeters: 0 }
const R2: RouteResult = { coordinates: [], distanceMeters: 13000, durationMs: 2000000, ascentMeters: 0 }

describe('detour snapshot stack', () => {
  it('returns null base on empty stack', () => {
    expect(peekDetourBase([])).toBeNull()
  })

  it('does not push when routeResult is null', () => {
    const stack = pushDetourSnapshot([], null)
    expect(stack).toHaveLength(0)
    expect(peekDetourBase(stack)).toBeNull()
  })

  it('captures the route before the first amenity insertion', () => {
    const stack = pushDetourSnapshot([], R0)
    expect(peekDetourBase(stack)).toEqual({ distanceMeters: R0.distanceMeters, durationMs: R0.durationMs })
  })

  it('AC4: second amenity uses route immediately before it as base, not the original start-to-end route', () => {
    // R0 = direct start→end route before any amenity
    // R1 = route after adding amenity A (base for the detour shown while A is the last waypoint)
    // R2 = route after adding amenity B (base for detour should be R1, not R0)
    const stack1 = pushDetourSnapshot([], R0)       // add amenity A; stack = [R0]
    const stack2 = pushDetourSnapshot(stack1, R1)    // add amenity B; stack = [R0, R1]

    const base = peekDetourBase(stack2)
    expect(base).toEqual({ distanceMeters: R1.distanceMeters, durationMs: R1.durationMs })

    // Detour for B should be R2 - R1, not R2 - R0
    const detourMeters = R2.distanceMeters - base!.distanceMeters
    expect(detourMeters).toBeCloseTo(R2.distanceMeters - R1.distanceMeters)
    expect(detourMeters).not.toBeCloseTo(R2.distanceMeters - R0.distanceMeters)
  })

  it('AC3: removing the last amenity pops the stack and restores the prior base', () => {
    const stack2 = pushDetourSnapshot(pushDetourSnapshot([], R0), R1)
    const stack1 = popDetourSnapshot(stack2)
    expect(peekDetourBase(stack1)).toEqual({ distanceMeters: R0.distanceMeters, durationMs: R0.durationMs })
  })

  it('removing the only amenity clears the base', () => {
    const stack1 = pushDetourSnapshot([], R0)
    const stack0 = popDetourSnapshot(stack1)
    expect(peekDetourBase(stack0)).toBeNull()
  })

  it('pop on empty stack is a no-op', () => {
    const result = popDetourSnapshot([])
    expect(result).toHaveLength(0)
  })

  it('three consecutive additions build the stack correctly', () => {
    const s1 = pushDetourSnapshot([], R0)
    const s2 = pushDetourSnapshot(s1, R1)
    const s3 = pushDetourSnapshot(s2, R2)
    expect(s3).toHaveLength(3)
    expect(peekDetourBase(s3)).toEqual({ distanceMeters: R2.distanceMeters, durationMs: R2.durationMs })
    expect(peekDetourBase(popDetourSnapshot(s3))).toEqual({ distanceMeters: R1.distanceMeters, durationMs: R1.durationMs })
    expect(peekDetourBase(popDetourSnapshot(popDetourSnapshot(s3)))).toEqual({ distanceMeters: R0.distanceMeters, durationMs: R0.durationMs })
  })
})

// 1 mile = 1609.344 m
describe('formatDetourSummary — Detour Distance string', () => {
  it('+1.0 mi / +6 min: typical single-amenity detour', () => {
    const base    = { distanceMeters: 16093.44,              durationMs: 4320000 }
    const current = { distanceMeters: 16093.44 + 1609.344,   durationMs: 4320000 + 360000 }
    expect(formatDetourSummary(base, current)).toBe('Adds 1.0 mi / 6 min vs previous route')
  })

  it('+0.5 mi / +1 min: short side-trip to a Water Station', () => {
    const base    = { distanceMeters: 8046.72,             durationMs: 1800000 }
    const current = { distanceMeters: 8046.72 + 804.672,   durationMs: 1800000 + 60000 }
    expect(formatDetourSummary(base, current)).toBe('Adds 0.5 mi / 1 min vs previous route')
  })

  it('+0.1 mi / +0 min: negligible detour rounds to zero minutes', () => {
    const base    = { distanceMeters: 32186.88,              durationMs: 7200000 }
    const current = { distanceMeters: 32186.88 + 160.9344,   durationMs: 7200000 + 15000 }
    expect(formatDetourSummary(base, current)).toBe('Adds 0.1 mi / 0 min vs previous route')
  })

  it('+5.0 mi / +30 min: large detour from a zero-distance base', () => {
    const base    = { distanceMeters: 0,              durationMs: 0 }
    const current = { distanceMeters: 5 * 1609.344,   durationMs: 1800000 }
    expect(formatDetourSummary(base, current)).toBe('Adds 5.0 mi / 30 min vs previous route')
  })

  it('+2.3 mi / +14 min: fractional miles and non-round minutes', () => {
    const base    = { distanceMeters: 0,                    durationMs: 0 }
    const current = { distanceMeters: 2.3 * 1609.344,       durationMs: 14 * 60000 }
    expect(formatDetourSummary(base, current)).toBe('Adds 2.3 mi / 14 min vs previous route')
  })
})
