import type { RouteResult } from './graphhopper'
import { metersToMiles } from './graphhopper'

export interface DetourSnapshot {
  distanceMeters: number
  durationMs: number
}

/** Push the current route onto the detour stack before adding an amenity waypoint. */
export function pushDetourSnapshot(
  stack: DetourSnapshot[],
  current: RouteResult | null
): DetourSnapshot[] {
  if (!current) return stack
  return [...stack, { distanceMeters: current.distanceMeters, durationMs: current.durationMs }]
}

/** Pop the top snapshot when removing an amenity waypoint. */
export function popDetourSnapshot(stack: DetourSnapshot[]): DetourSnapshot[] {
  return stack.length > 0 ? stack.slice(0, -1) : stack
}

/** The base used for Detour Distance display — the route just before the last amenity was inserted. */
export function peekDetourBase(stack: DetourSnapshot[]): DetourSnapshot | null {
  return stack.length > 0 ? stack[stack.length - 1] : null
}

/** Format the "Adds X.X mi / Y min vs previous route" string shown in the route summary. */
export function formatDetourSummary(
  base: DetourSnapshot,
  current: DetourSnapshot
): string {
  const extraMiles = metersToMiles(current.distanceMeters - base.distanceMeters)
  const extraMins = Math.round((current.durationMs - base.durationMs) / 60000)
  return `Adds ${extraMiles.toFixed(1)} mi / ${extraMins} min vs previous route`
}
