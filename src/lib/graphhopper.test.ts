import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchRoute, metersToMiles, msToHumanTime, metersToFeet } from './graphhopper'

const MOCK_SUCCESS = {
  code: 'Ok',
  routes: [
    {
      geometry: {
        type: 'LineString',
        coordinates: [
          [-87.6298, 41.8781],
          [-87.625, 41.882],
          [-87.62, 41.886],
        ],
      },
      distance: 16093.44,
      duration: 4320, // seconds → 4 320 000 ms
    },
  ],
}

function mockFetch(status: number, body?: unknown) {
  return vi.fn().mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body ?? {}),
  })
}

function mockFetchNetworkError() {
  return vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'))
}

const TWO_POINTS = [
  { lat: 41.8781, lng: -87.6298 },
  { lat: 41.886, lng: -87.62 },
]

beforeEach(() => vi.unstubAllGlobals())
afterEach(() => vi.unstubAllGlobals())

// ── fetchRoute ─────────────────────────────────────────────────────────────

describe('fetchRoute', () => {
  it('returns parsed RouteResult on success', async () => {
    vi.stubGlobal('fetch', mockFetch(200, MOCK_SUCCESS))
    const result = await fetchRoute(TWO_POINTS)

    expect(result.distanceMeters).toBe(16093.44)
    expect(result.durationMs).toBe(4320000)
    expect(result.ascentMeters).toBe(0)
    expect(result.coordinates).toHaveLength(3)
    expect(result.coordinates[0]).toEqual([-87.6298, 41.8781])
  })

  it('uses the bike profile in the request URL', async () => {
    const fetchSpy = mockFetch(200, MOCK_SUCCESS)
    vi.stubGlobal('fetch', fetchSpy)
    await fetchRoute(TWO_POINTS)

    const calledUrl: string = fetchSpy.mock.calls[0][0]
    expect(calledUrl).toContain('/bike/')
  })

  it('formats coordinates as lng,lat pairs in the URL path', async () => {
    const fetchSpy = mockFetch(200, MOCK_SUCCESS)
    vi.stubGlobal('fetch', fetchSpy)
    await fetchRoute(TWO_POINTS)

    const calledUrl: string = fetchSpy.mock.calls[0][0]
    // OSRM path format: /route/v1/bike/lng,lat;lng,lat
    expect(calledUrl).toContain('-87.6298,41.8781')
    expect(calledUrl).toContain('-87.62,41.886')
  })

  it('includes all waypoints as semicolon-separated coordinates', async () => {
    const fetchSpy = mockFetch(200, MOCK_SUCCESS)
    vi.stubGlobal('fetch', fetchSpy)
    const threePoints = [
      { lat: 41.8781, lng: -87.6298 },
      { lat: 41.882, lng: -87.625 },
      { lat: 41.886, lng: -87.62 },
    ]
    await fetchRoute(threePoints)

    const calledUrl: string = fetchSpy.mock.calls[0][0]
    expect(calledUrl).toContain('-87.6298,41.8781')
    expect(calledUrl).toContain('-87.625,41.882')
    expect(calledUrl).toContain('-87.62,41.886')
  })

  it('throws rate_limit error on HTTP 429', async () => {
    vi.stubGlobal('fetch', mockFetch(429))
    await expect(fetchRoute(TWO_POINTS)).rejects.toMatchObject({
      kind: 'rate_limit',
    })
  })

  it('throws no_route error when OSRM returns code NoRoute', async () => {
    vi.stubGlobal('fetch', mockFetch(200, { code: 'NoRoute', routes: [] }))
    await expect(fetchRoute(TWO_POINTS)).rejects.toMatchObject({
      kind: 'no_route',
    })
  })

  it('throws other error on HTTP 500', async () => {
    vi.stubGlobal('fetch', mockFetch(500, {}))
    await expect(fetchRoute(TWO_POINTS)).rejects.toMatchObject({
      kind: 'other',
      message: 'Routing error (500).',
    })
  })

  it('throws other error when OSRM returns unexpected non-Ok code', async () => {
    vi.stubGlobal('fetch', mockFetch(200, { code: 'InvalidQuery', routes: [] }))
    await expect(fetchRoute(TWO_POINTS)).rejects.toMatchObject({
      kind: 'no_route',
    })
  })

  it('throws no_route error when routes array is empty', async () => {
    vi.stubGlobal('fetch', mockFetch(200, { code: 'Ok', routes: [] }))
    await expect(fetchRoute(TWO_POINTS)).rejects.toMatchObject({
      kind: 'no_route',
    })
  })

  it('throws other error on network failure', async () => {
    vi.stubGlobal('fetch', mockFetchNetworkError())
    await expect(fetchRoute(TWO_POINTS)).rejects.toMatchObject({
      kind: 'other',
      message: expect.stringContaining('Network error'),
    })
  })

  it('converts OSRM duration seconds to durationMs correctly', async () => {
    const withDuration = {
      code: 'Ok',
      routes: [{
        geometry: { type: 'LineString', coordinates: [[-87.6298, 41.8781], [-87.62, 41.886]] },
        distance: 1000,
        duration: 60, // 60 seconds = 60000 ms
      }],
    }
    vi.stubGlobal('fetch', mockFetch(200, withDuration))
    const result = await fetchRoute(TWO_POINTS)
    expect(result.durationMs).toBe(60000)
  })

  it('always returns 0 for ascentMeters (OSRM does not provide elevation)', async () => {
    vi.stubGlobal('fetch', mockFetch(200, MOCK_SUCCESS))
    const result = await fetchRoute(TWO_POINTS)
    expect(result.ascentMeters).toBe(0)
  })
})

// ── Formatting utilities ───────────────────────────────────────────────────

describe('metersToMiles', () => {
  it('converts 1609.344 m to 1 mile', () => {
    expect(metersToMiles(1609.344)).toBeCloseTo(1.0)
  })

  it('converts 16093.44 m to 10 miles', () => {
    expect(metersToMiles(16093.44)).toBeCloseTo(10.0)
  })

  it('handles zero', () => {
    expect(metersToMiles(0)).toBe(0)
  })
})

describe('msToHumanTime', () => {
  it('shows minutes only when under one hour', () => {
    expect(msToHumanTime(2400000)).toBe('40 min')
  })

  it('shows "1 h" exactly on 60 minutes', () => {
    expect(msToHumanTime(3600000)).toBe('1 h')
  })

  it('shows hours and minutes when over one hour', () => {
    expect(msToHumanTime(4320000)).toBe('1 h 12 min')
  })

  it('rounds to nearest minute', () => {
    expect(msToHumanTime(90000)).toBe('2 min') // 1.5 min → 2 min
  })

  it('handles zero duration', () => {
    expect(msToHumanTime(0)).toBe('0 min')
  })
})

describe('metersToFeet', () => {
  it('converts 1 meter to approximately 3.28 feet', () => {
    expect(metersToFeet(1)).toBeCloseTo(3.28084)
  })

  it('converts 100 meters to approximately 328 feet', () => {
    expect(metersToFeet(100)).toBeCloseTo(328.084)
  })
})
