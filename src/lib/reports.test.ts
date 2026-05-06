import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
}))

import { supabase } from './supabase'
import {
  activeReportKey,
  fetchAllActiveReports,
  submitReport,
  markFixed,
} from './reports'

beforeEach(() => {
  vi.clearAllMocks()
})

// ── activeReportKey ───────────────────────────────────────────────────────────

describe('activeReportKey', () => {
  it('returns osm:<id> for an OSM amenity', () => {
    expect(activeReportKey('osm', 'node-12345', null)).toBe('osm:node-12345')
  })

  it('returns group:<id> for a Group Amenity', () => {
    expect(activeReportKey('group', null, 'uuid-abc')).toBe('group:uuid-abc')
  })

  it('throws when amenity_type is osm but osmId is null', () => {
    expect(() => activeReportKey('osm', null, null)).toThrow()
  })

  it('throws when amenity_type is group but groupAmenityId is null', () => {
    expect(() => activeReportKey('group', null, null)).toThrow()
  })
})

// ── fetchAllActiveReports ─────────────────────────────────────────────────────

describe('fetchAllActiveReports', () => {
  function mockSelect(result: { data: unknown; error: unknown }) {
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue(result),
        }),
      }),
    } as unknown as ReturnType<typeof supabase.from>)
  }

  it('returns an empty map when there are no active reports', async () => {
    mockSelect({ data: [], error: null })
    const map = await fetchAllActiveReports()
    expect(map.size).toBe(0)
  })

  it('returns an empty map when data is null', async () => {
    mockSelect({ data: null, error: null })
    const map = await fetchAllActiveReports()
    expect(map.size).toBe(0)
  })

  it('builds a map keyed by osm:<id> for OSM amenity reports', async () => {
    mockSelect({
      data: [
        {
          amenity_type: 'osm',
          osm_id: 'node-1',
          group_amenity_id: null,
          reporter_email: 'alice@example.com',
          created_at: '2026-05-01T12:00:00Z',
        },
      ],
      error: null,
    })

    const map = await fetchAllActiveReports()
    expect(map.has('osm:node-1')).toBe(true)
    expect(map.get('osm:node-1')).toEqual({
      reporter_email: 'alice@example.com',
      created_at: '2026-05-01T12:00:00Z',
    })
  })

  it('builds a map keyed by group:<id> for Group Amenity reports', async () => {
    mockSelect({
      data: [
        {
          amenity_type: 'group',
          osm_id: null,
          group_amenity_id: 'uuid-abc',
          reporter_email: 'bob@example.com',
          created_at: '2026-05-02T08:00:00Z',
        },
      ],
      error: null,
    })

    const map = await fetchAllActiveReports()
    expect(map.has('group:uuid-abc')).toBe(true)
    expect(map.get('group:uuid-abc')).toMatchObject({ reporter_email: 'bob@example.com' })
  })

  it('keeps only the most-recent report per amenity (rows arrive desc)', async () => {
    mockSelect({
      data: [
        {
          amenity_type: 'osm',
          osm_id: 'node-1',
          group_amenity_id: null,
          reporter_email: 'newer@example.com',
          created_at: '2026-05-03T00:00:00Z',
        },
        {
          amenity_type: 'osm',
          osm_id: 'node-1',
          group_amenity_id: null,
          reporter_email: 'older@example.com',
          created_at: '2026-05-01T00:00:00Z',
        },
      ],
      error: null,
    })

    const map = await fetchAllActiveReports()
    expect(map.get('osm:node-1')?.reporter_email).toBe('newer@example.com')
  })

  it('throws when supabase returns an error', async () => {
    mockSelect({ data: null, error: { message: 'connection refused' } })
    await expect(fetchAllActiveReports()).rejects.toMatchObject({ message: 'connection refused' })
  })
})

// ── submitReport ──────────────────────────────────────────────────────────────

describe('submitReport', () => {
  function mockInsert(result: { data: unknown; error: unknown }) {
    const insertMock = vi.fn().mockResolvedValue(result)
    vi.mocked(supabase.from).mockReturnValue({
      insert: insertMock,
    } as unknown as ReturnType<typeof supabase.from>)
    return insertMock
  }

  it('inserts a report row with active=true for an OSM amenity', async () => {
    const insertMock = mockInsert({ data: null, error: null })

    await submitReport({
      amenityType: 'osm',
      osmId: 'node-42',
      groupAmenityId: null,
      reporterEmail: 'user@example.com',
      note: 'Door is broken',
    })

    expect(insertMock).toHaveBeenCalledWith({
      amenity_type: 'osm',
      osm_id: 'node-42',
      group_amenity_id: null,
      reporter_email: 'user@example.com',
      note: 'Door is broken',
      active: true,
    })
  })

  it('inserts a report row for a Group Amenity', async () => {
    const insertMock = mockInsert({ data: null, error: null })

    await submitReport({
      amenityType: 'group',
      osmId: null,
      groupAmenityId: 'uuid-xyz',
      reporterEmail: 'user@example.com',
      note: null,
    })

    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ amenity_type: 'group', group_amenity_id: 'uuid-xyz' })
    )
  })

  it('converts empty note to null before inserting', async () => {
    const insertMock = mockInsert({ data: null, error: null })

    await submitReport({
      amenityType: 'osm',
      osmId: 'node-1',
      groupAmenityId: null,
      reporterEmail: 'user@example.com',
      note: '',
    })

    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ note: null }))
  })

  it('throws when supabase returns an error', async () => {
    mockInsert({ data: null, error: { message: 'violates RLS' } })

    await expect(
      submitReport({
        amenityType: 'osm',
        osmId: 'node-1',
        groupAmenityId: null,
        reporterEmail: 'user@example.com',
        note: null,
      })
    ).rejects.toMatchObject({ message: 'violates RLS' })
  })
})

// ── markFixed ─────────────────────────────────────────────────────────────────

describe('markFixed', () => {
  // Records every .eq(field, value) call in the chain.
  // The chain object is an object (not a bare Promise) so that .eq() returns
  // a proper thenable. Promise methods are bound to the underlying Promise so
  // that `await` works correctly (avoids "incompatible receiver" errors).
  function makeUpdateChain(finalResult: { data: unknown; error: unknown }) {
    const eqCalls: Array<[string, unknown]> = []
    let capturedUpdateArgs: unknown

    const resolvedPromise = Promise.resolve(finalResult)

    // A chainable node: supports .eq() for further chaining AND .then/.catch
    // bound to the underlying resolved promise so `await` works.
    function makeNode() {
      return {
        eq: eqFn,
        then: resolvedPromise.then.bind(resolvedPromise),
        catch: resolvedPromise.catch.bind(resolvedPromise),
        finally: resolvedPromise.finally.bind(resolvedPromise),
      }
    }

    const eqFn = vi.fn((field: string, value: unknown) => {
      eqCalls.push([field, value])
      return makeNode()
    })

    const updateMock = vi.fn((args: unknown) => {
      capturedUpdateArgs = args
      return makeNode()
    })

    vi.mocked(supabase.from).mockReturnValue({
      update: updateMock,
    } as unknown as ReturnType<typeof supabase.from>)

    return {
      eqCalls,
      updateMock,
      getUpdateArgs: () => capturedUpdateArgs,
    }
  }

  it('throws when amenity_type is osm but osmId is null', async () => {
    await expect(markFixed('osm', null, null)).rejects.toThrow('invalid amenity reference')
  })

  it('throws when amenity_type is group but groupAmenityId is null', async () => {
    await expect(markFixed('group', null, null)).rejects.toThrow('invalid amenity reference')
  })

  it('sets active=false and filters by active=true, amenity_type=osm, osm_id for an OSM amenity', async () => {
    const { eqCalls, getUpdateArgs } = makeUpdateChain({ data: null, error: null })

    await markFixed('osm', 'node-99', null)

    expect(supabase.from).toHaveBeenCalledWith('reports')
    expect(getUpdateArgs()).toEqual({ active: false })
    expect(eqCalls).toContainEqual(['active', true])
    expect(eqCalls).toContainEqual(['amenity_type', 'osm'])
    expect(eqCalls).toContainEqual(['osm_id', 'node-99'])
    // Must NOT accidentally touch group_amenity_id rows
    expect(eqCalls.map(([f]) => f)).not.toContain('group_amenity_id')
  })

  it('sets active=false and filters by active=true, amenity_type=group, group_amenity_id for a Group Amenity', async () => {
    const { eqCalls, getUpdateArgs } = makeUpdateChain({ data: null, error: null })

    await markFixed('group', null, 'uuid-abc')

    expect(supabase.from).toHaveBeenCalledWith('reports')
    expect(getUpdateArgs()).toEqual({ active: false })
    expect(eqCalls).toContainEqual(['active', true])
    expect(eqCalls).toContainEqual(['amenity_type', 'group'])
    expect(eqCalls).toContainEqual(['group_amenity_id', 'uuid-abc'])
    // Must NOT accidentally touch osm rows
    expect(eqCalls.map(([f]) => f)).not.toContain('osm_id')
  })

  it('throws when supabase returns an error', async () => {
    makeUpdateChain({ data: null, error: { message: 'permission denied' } })

    await expect(markFixed('osm', 'node-1', null)).rejects.toMatchObject({
      message: 'permission denied',
    })
  })
})
