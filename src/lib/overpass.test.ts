import { describe, it, expect } from 'vitest'
import { parseOverpassResponse } from './overpass'
import type { OverpassResponse } from './overpass'

describe('parseOverpassResponse', () => {
  it('parses a bathroom node', () => {
    const data: OverpassResponse = {
      elements: [
        { type: 'node', id: 1, lat: 37.77, lon: -122.41, tags: { amenity: 'toilets' } },
      ],
    }
    const result = parseOverpassResponse(data)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: 'node-1', lat: 37.77, lng: -122.41, type: 'bathroom' })
  })

  it('parses a water station node', () => {
    const data: OverpassResponse = {
      elements: [
        { type: 'node', id: 2, lat: 37.78, lon: -122.42, tags: { amenity: 'drinking_water' } },
      ],
    }
    const result = parseOverpassResponse(data)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: 'node-2', type: 'water' })
  })

  it('parses a combined amenity when a toilets node also has drinking_water=yes', () => {
    const data: OverpassResponse = {
      elements: [
        {
          type: 'node',
          id: 3,
          lat: 37.79,
          lon: -122.43,
          tags: { amenity: 'toilets', drinking_water: 'yes' },
        },
      ],
    }
    const result = parseOverpassResponse(data)
    expect(result[0].type).toBe('both')
  })

  it('parses a combined amenity when a drinking_water node also has toilets=yes', () => {
    const data: OverpassResponse = {
      elements: [
        {
          type: 'node',
          id: 4,
          lat: 37.79,
          lon: -122.43,
          tags: { amenity: 'drinking_water', toilets: 'yes' },
        },
      ],
    }
    const result = parseOverpassResponse(data)
    expect(result[0].type).toBe('both')
  })

  it('parses a way element using its center coordinates', () => {
    const data: OverpassResponse = {
      elements: [
        {
          type: 'way',
          id: 100,
          center: { lat: 37.8, lon: -122.44 },
          tags: { amenity: 'toilets' },
        },
      ],
    }
    const result = parseOverpassResponse(data)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: 'way-100', lat: 37.8, lng: -122.44, type: 'bathroom' })
  })

  it('includes the name tag when present', () => {
    const data: OverpassResponse = {
      elements: [
        {
          type: 'node',
          id: 5,
          lat: 37.77,
          lon: -122.41,
          tags: { amenity: 'toilets', name: 'Park Restroom' },
        },
      ],
    }
    const result = parseOverpassResponse(data)
    expect(result[0].name).toBe('Park Restroom')
  })

  it('omits name when tag is absent', () => {
    const data: OverpassResponse = {
      elements: [{ type: 'node', id: 6, lat: 37.77, lon: -122.41, tags: { amenity: 'toilets' } }],
    }
    const result = parseOverpassResponse(data)
    expect(result[0].name).toBeUndefined()
  })

  it('skips elements with no coordinates', () => {
    const data: OverpassResponse = {
      elements: [{ type: 'way', id: 7, tags: { amenity: 'toilets' } }],
    }
    expect(parseOverpassResponse(data)).toHaveLength(0)
  })

  it('skips elements without matching amenity tags', () => {
    const data: OverpassResponse = {
      elements: [{ type: 'node', id: 8, lat: 37.77, lon: -122.41, tags: { amenity: 'cafe' } }],
    }
    expect(parseOverpassResponse(data)).toHaveLength(0)
  })

  it('returns empty array for empty elements list', () => {
    expect(parseOverpassResponse({ elements: [] })).toHaveLength(0)
  })

  it('parses multiple elements of different types', () => {
    const data: OverpassResponse = {
      elements: [
        { type: 'node', id: 10, lat: 1, lon: 1, tags: { amenity: 'toilets' } },
        { type: 'node', id: 11, lat: 2, lon: 2, tags: { amenity: 'drinking_water' } },
        {
          type: 'node',
          id: 12,
          lat: 3,
          lon: 3,
          tags: { amenity: 'toilets', drinking_water: 'yes' },
        },
      ],
    }
    const result = parseOverpassResponse(data)
    expect(result).toHaveLength(3)
    expect(result.map(a => a.type)).toEqual(['bathroom', 'water', 'both'])
  })
})
