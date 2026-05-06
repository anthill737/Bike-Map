export interface NominatimResult {
  place_id: number
  display_name: string
  lat: string
  lon: string
}

export async function searchNominatim(query: string): Promise<NominatimResult[]> {
  const params = new URLSearchParams({
    format: 'json',
    q: query,
    limit: '5',
    addressdetails: '0',
  })
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?${params}`,
    { headers: { 'Accept-Language': 'en' } }
  )
  if (!res.ok) throw new Error(`Nominatim search failed: ${res.status}`)
  const data: unknown = await res.json()
  if (!Array.isArray(data)) throw new Error('Unexpected Nominatim response format')
  return data as NominatimResult[]
}
