export interface RouteResult {
  coordinates: [number, number][]
  distanceMeters: number
  durationMs: number
  ascentMeters: number
}

export type RouteErrorKind = 'rate_limit' | 'no_route' | 'other'

export interface RouteError {
  kind: RouteErrorKind
  message: string
}

interface RoutePoint {
  lat: number
  lng: number
}

// Uses OSRM public demo server — no API key required.
// Elevation gain is not available from this endpoint; ascentMeters is always 0.
export async function fetchRoute(
  points: RoutePoint[]
): Promise<RouteResult> {
  const coords = points.map(p => `${p.lng},${p.lat}`).join(';')
  const url = `https://router.project-osrm.org/route/v1/bike/${coords}?overview=full&geometries=geojson`

  let res: Response
  try {
    res = await fetch(url)
  } catch {
    throw { kind: 'other', message: 'Network error. Check your connection and try again.' } as RouteError
  }

  if (res.status === 429) {
    throw {
      kind: 'rate_limit',
      message: 'Too many routing requests. Please wait a moment and try again.',
    } as RouteError
  }

  if (!res.ok) {
    throw {
      kind: 'other',
      message: `Routing error (${res.status}).`,
    } as RouteError
  }

  const data = await res.json()

  if (data.code === 'NoRoute' || !data.routes?.[0]) {
    throw {
      kind: 'no_route',
      message: 'No route found between these points. Try different locations.',
    } as RouteError
  }

  if (data.code !== 'Ok') {
    throw {
      kind: 'other',
      message: `Routing error: ${data.code ?? 'unknown'}.`,
    } as RouteError
  }

  const route = data.routes[0]

  return {
    coordinates: route.geometry.coordinates as [number, number][],
    distanceMeters: route.distance as number,
    durationMs: (route.duration as number) * 1000,
    ascentMeters: 0,
  }
}

export function metersToMiles(m: number): number {
  return m / 1609.344
}

export function msToHumanTime(ms: number): string {
  const totalMinutes = Math.round(ms / 60000)
  if (totalMinutes < 60) return `${totalMinutes} min`
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return mins === 0 ? `${hours} h` : `${hours} h ${mins} min`
}

export function metersToFeet(m: number): number {
  return m * 3.28084
}
