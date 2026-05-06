import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { searchNominatim } from './nominatim'

describe('searchNominatim', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns results from Nominatim API', async () => {
    const mockResults = [
      { place_id: 1, display_name: 'Chicago, Cook County, Illinois, United States', lat: '41.8781', lon: '-87.6298' },
      { place_id: 2, display_name: 'Chicago, Illinois, United States', lat: '41.8500', lon: '-87.6500' },
    ]
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => mockResults,
    } as Response)

    const results = await searchNominatim('Chicago')

    expect(results).toEqual(mockResults)
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('nominatim.openstreetmap.org/search'),
      expect.objectContaining({ headers: expect.objectContaining({ 'Accept-Language': 'en' }) })
    )
  })

  it('includes query and format params in the URL', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    } as Response)

    await searchNominatim('Michigan Ave, Chicago')

    const url = vi.mocked(fetch).mock.calls[0][0] as string
    expect(url).toContain('format=json')
    expect(url).toContain('Michigan')
    expect(url).toContain('limit=5')
  })

  it('throws on non-ok HTTP response', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => [],
    } as Response)

    await expect(searchNominatim('Chicago')).rejects.toThrow('Nominatim search failed: 429')
  })

  it('throws when response is not an array', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ error: 'no results' }),
    } as Response)

    await expect(searchNominatim('Chicago')).rejects.toThrow(
      'Unexpected Nominatim response format'
    )
  })

  it('returns empty array when Nominatim finds nothing', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    } as Response)

    const results = await searchNominatim('xyzzy-no-place-exists')
    expect(results).toEqual([])
  })
})
