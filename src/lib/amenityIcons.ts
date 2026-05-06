import type { AmenityType } from './overpass'

export interface AmenityIconConfig {
  id: string
  amenityType: AmenityType
  color: string
}

// OSM Amenity layers — amber/blue/green with white stroke
export const OSM_AMENITY_LAYERS: readonly AmenityIconConfig[] = [
  { id: 'amenities-bathroom', amenityType: 'bathroom', color: '#D97706' },
  { id: 'amenities-water',    amenityType: 'water',    color: '#2563EB' },
  { id: 'amenities-both',     amenityType: 'both',     color: '#16A34A' },
]

// Group Amenity layers — rose/cyan/violet with black stroke (visually distinct from OSM)
export const GROUP_AMENITY_LAYERS: readonly AmenityIconConfig[] = [
  { id: 'group-amenities-bathroom', amenityType: 'bathroom', color: '#e11d48' },
  { id: 'group-amenities-water',    amenityType: 'water',    color: '#0891b2' },
  { id: 'group-amenities-both',     amenityType: 'both',     color: '#7c3aed' },
]

/** Return the layer id and color for a given amenity source and type. */
export function getAmenityIconConfig(source: 'osm' | 'group', type: AmenityType): AmenityIconConfig {
  const layers = source === 'osm' ? OSM_AMENITY_LAYERS : GROUP_AMENITY_LAYERS
  return layers.find(l => l.amenityType === type)!
}
