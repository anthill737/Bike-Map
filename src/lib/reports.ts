import { supabase } from './supabase'

export interface ActiveReportSummary {
  reporter_email: string
  created_at: string
}

export type ActiveReportsMap = Map<string, ActiveReportSummary>

export function activeReportKey(
  amenityType: 'osm' | 'group',
  osmId: string | null,
  groupAmenityId: string | null
): string {
  if (amenityType === 'osm' && osmId) return `osm:${osmId}`
  if (amenityType === 'group' && groupAmenityId) return `group:${groupAmenityId}`
  throw new Error(
    `Invalid amenity ref: type=${amenityType} osmId=${osmId} groupId=${groupAmenityId}`
  )
}

// ── Dev-mode in-memory mock ───────────────────────────────────────────────────
// Active in the browser when VITE_DEV_SKIP_AUTH=true.
// Disabled in Vitest (import.meta.env.VITEST is truthy) so mocked-supabase tests run normally.

const IS_DEV_BROWSER_MODE =
  !import.meta.env.VITEST &&
  import.meta.env.VITE_DEV_SKIP_AUTH === 'true'

interface MockReportRow {
  reporter_email: string
  created_at: string
}

// Persists for the lifetime of the page; resets on refresh.
const devMockReports = new Map<string, MockReportRow>()

// ── fetchAllActiveReports ─────────────────────────────────────────────────────

export async function fetchAllActiveReports(): Promise<ActiveReportsMap> {
  if (IS_DEV_BROWSER_MODE) {
    const result: ActiveReportsMap = new Map()
    for (const [key, row] of devMockReports) {
      result.set(key, { reporter_email: row.reporter_email, created_at: row.created_at })
    }
    return result
  }

  const { data, error } = await supabase
    .from('reports')
    .select('amenity_type, osm_id, group_amenity_id, reporter_email, created_at')
    .eq('active', true)
    .order('created_at', { ascending: false })

  if (error) throw error

  const map: ActiveReportsMap = new Map()
  for (const row of (data ?? []) as Array<{
    amenity_type: 'osm' | 'group'
    osm_id: string | null
    group_amenity_id: string | null
    reporter_email: string
    created_at: string
  }>) {
    const key = activeReportKey(row.amenity_type, row.osm_id, row.group_amenity_id)
    if (!map.has(key)) {
      // ordered desc, so first entry is most recent
      map.set(key, { reporter_email: row.reporter_email, created_at: row.created_at })
    }
  }
  return map
}

// ── submitReport ──────────────────────────────────────────────────────────────

export interface SubmitReportParams {
  amenityType: 'osm' | 'group'
  osmId: string | null
  groupAmenityId: string | null
  reporterEmail: string
  note: string | null
}

export async function submitReport(params: SubmitReportParams): Promise<void> {
  const { amenityType, osmId, groupAmenityId, reporterEmail, note } = params

  if (IS_DEV_BROWSER_MODE) {
    const key = activeReportKey(amenityType, osmId, groupAmenityId)
    devMockReports.set(key, {
      reporter_email: reporterEmail,
      created_at: new Date().toISOString(),
    })
    return
  }

  const { error } = await supabase.from('reports').insert({
    amenity_type: amenityType,
    osm_id: osmId,
    group_amenity_id: groupAmenityId,
    reporter_email: reporterEmail,
    note: note || null,
    active: true,
  })
  if (error) throw error
}

// ── markFixed ─────────────────────────────────────────────────────────────────

export async function markFixed(
  amenityType: 'osm' | 'group',
  osmId: string | null,
  groupAmenityId: string | null
): Promise<void> {
  if (amenityType === 'osm' && !osmId) {
    throw new Error('markFixed: invalid amenity reference')
  }
  if (amenityType === 'group' && !groupAmenityId) {
    throw new Error('markFixed: invalid amenity reference')
  }

  if (IS_DEV_BROWSER_MODE) {
    devMockReports.delete(activeReportKey(amenityType, osmId, groupAmenityId))
    return
  }

  let q = supabase
    .from('reports')
    .update({ active: false })
    .eq('active', true)
    .eq('amenity_type', amenityType)

  if (amenityType === 'osm') {
    q = q.eq('osm_id', osmId!)
  } else {
    q = q.eq('group_amenity_id', groupAmenityId!)
  }

  const { error } = await q
  if (error) throw error
}
