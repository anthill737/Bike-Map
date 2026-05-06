export type AmenityType = 'bathroom' | 'water' | 'both'

export interface Amenity {
  id: string
  lat: number
  lng: number
  type: AmenityType
  name?: string
}

interface OverpassElement {
  type: string
  id: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags?: Record<string, string>
}

export interface OverpassResponse {
  elements: OverpassElement[]
}

// Try endpoints in order; the first to succeed wins.
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.openstreetmap.fr/api/interpreter',
]

async function fetchFromOverpass(query: string): Promise<OverpassResponse> {
  const body = `data=${encodeURIComponent(query)}`
  let lastErr: unknown

  for (const url of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(25_000),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response.json() as Promise<OverpassResponse>
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr
}

export function parseOverpassResponse(data: OverpassResponse): Amenity[] {
  const results: Amenity[] = []

  for (const el of data.elements) {
    const lat = el.lat ?? el.center?.lat
    const lon = el.lon ?? el.center?.lon
    if (lat === undefined || lon === undefined) continue

    const tags = el.tags ?? {}
    const isBathroom = tags.amenity === 'toilets' || tags.toilets === 'yes'
    const isWater = tags.amenity === 'drinking_water' || tags.drinking_water === 'yes'

    if (!isBathroom && !isWater) continue

    const type: AmenityType = isBathroom && isWater ? 'both' : isBathroom ? 'bathroom' : 'water'

    results.push({
      id: `${el.type}-${el.id}`,
      lat,
      lng: lon,
      type,
      name: tags.name,
    })
  }

  return results
}

export async function fetchAmenities(bounds: {
  south: number
  west: number
  north: number
  east: number
}): Promise<Amenity[]> {
  const { south, west, north, east } = bounds
  const bbox = `${south},${west},${north},${east}`
  const query =
    '[out:json][timeout:25];' +
    '(' +
    `node["amenity"="toilets"](${bbox});` +
    `node["amenity"="drinking_water"](${bbox});` +
    `way["amenity"="toilets"](${bbox});` +
    `way["amenity"="drinking_water"](${bbox});` +
    ');' +
    'out center;'

  const data = await fetchFromOverpass(query)
  return parseOverpassResponse(data)
}
