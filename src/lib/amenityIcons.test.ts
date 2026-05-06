import { describe, it, expect } from 'vitest'
import { getAmenityIconConfig } from './amenityIcons'
import type { AmenityType } from './overpass'

const ALL_TYPES: AmenityType[] = ['bathroom', 'water', 'both']

describe('getAmenityIconConfig — OSM vs Group distinctions', () => {
  it.each(ALL_TYPES)('OSM and Group %s return different layer IDs', (type) => {
    const osm = getAmenityIconConfig('osm', type)
    const group = getAmenityIconConfig('group', type)
    expect(osm.id).not.toBe(group.id)
  })

  it.each(ALL_TYPES)('OSM and Group %s return different colors', (type) => {
    const osm = getAmenityIconConfig('osm', type)
    const group = getAmenityIconConfig('group', type)
    expect(osm.color).not.toBe(group.color)
  })

  it('OSM bathroom layer ID is amenities-bathroom', () => {
    expect(getAmenityIconConfig('osm', 'bathroom').id).toBe('amenities-bathroom')
  })

  it('Group bathroom layer ID is group-amenities-bathroom', () => {
    expect(getAmenityIconConfig('group', 'bathroom').id).toBe('group-amenities-bathroom')
  })

  it('OSM water layer ID is amenities-water', () => {
    expect(getAmenityIconConfig('osm', 'water').id).toBe('amenities-water')
  })

  it('Group water layer ID is group-amenities-water', () => {
    expect(getAmenityIconConfig('group', 'water').id).toBe('group-amenities-water')
  })

  it('OSM both (Combined Amenity) layer ID is amenities-both', () => {
    expect(getAmenityIconConfig('osm', 'both').id).toBe('amenities-both')
  })

  it('Group both (Combined Amenity) layer ID is group-amenities-both', () => {
    expect(getAmenityIconConfig('group', 'both').id).toBe('group-amenities-both')
  })

  it('all three OSM layer IDs are distinct from one another', () => {
    const ids = ALL_TYPES.map(t => getAmenityIconConfig('osm', t).id)
    expect(new Set(ids).size).toBe(3)
  })

  it('all three Group layer IDs are distinct from one another', () => {
    const ids = ALL_TYPES.map(t => getAmenityIconConfig('group', t).id)
    expect(new Set(ids).size).toBe(3)
  })
})
