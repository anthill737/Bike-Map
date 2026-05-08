import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./supabase', () => ({
  supabase: {
    from: vi.fn(),
    auth: {
      getSession: vi.fn(),
    },
  },
}))

import { supabase } from './supabase'
import { saveRoute, listSavedRoutes, type SavedRoute } from './routes'
import type { RoutePoint } from '../components/RoutePlanPanel'

const START: RoutePoint = { lat: 41.878, lng: -87.629, label: 'Lincoln Park' }
const END: RoutePoint = { lat: 41.9, lng: -87.6, label: 'Wicker Park' }
const WAYPOINTS: RoutePoint[] = [{ lat: 41.89, lng: -87.61, label: 'Logan Square', source: 'manual' }]

const SAVED_ROUTE: SavedRoute = {
  id: 'abc-123',
  name: 'Morning Ride',
  creator_email: 'rider@example.com',
  created_at: '2026-05-04T10:00:00Z',
  start_point: START,
  end_point: END,
  waypoints: WAYPOINTS,
  group_id: 'default',
}

function mockSession(email: string | null = 'rider@example.com') {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked((supabase.auth as any).getSession).mockResolvedValue({
    data: { session: email ? { user: { email } } : null },
    error: null,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

// ── saveRoute ─────────────────────────────────────────────────────────────────

describe('saveRoute', () => {
  function mockInsert(result: { data: unknown; error: unknown }) {
    vi.mocked(supabase.from).mockReturnValue({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue(result),
        }),
      }),
    } as unknown as ReturnType<typeof supabase.from>)
  }

  it('inserts a route row and returns the saved route', async () => {
    mockInsert({ data: SAVED_ROUTE, error: null })

    const result = await saveRoute({
      name: 'Morning Ride',
      creatorEmail: 'rider@example.com',
      startPoint: START,
      endPoint: END,
      waypoints: WAYPOINTS,
    })

    expect(result).toEqual(SAVED_ROUTE)
    expect(supabase.from).toHaveBeenCalledWith('routes')
  })

  it('passes the correct fields to the insert call', async () => {
    const insertMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: SAVED_ROUTE, error: null }),
      }),
    })
    vi.mocked(supabase.from).mockReturnValue({
      insert: insertMock,
    } as unknown as ReturnType<typeof supabase.from>)

    await saveRoute({
      name: 'Morning Ride',
      creatorEmail: 'rider@example.com',
      startPoint: START,
      endPoint: END,
      waypoints: WAYPOINTS,
    })

    expect(insertMock).toHaveBeenCalledWith({
      name: 'Morning Ride',
      creator_email: 'rider@example.com',
      start_point: START,
      end_point: END,
      waypoints: WAYPOINTS,
    })
  })

  it('saves a route with no waypoints', async () => {
    const routeNoWaypoints: SavedRoute = { ...SAVED_ROUTE, waypoints: [] }
    mockInsert({ data: routeNoWaypoints, error: null })

    const result = await saveRoute({
      name: 'Simple Ride',
      creatorEmail: 'rider@example.com',
      startPoint: START,
      endPoint: END,
      waypoints: [],
    })

    expect(result.waypoints).toEqual([])
  })

  it('throws when supabase returns an RLS error', async () => {
    mockInsert({ data: null, error: { message: 'new row violates row-level security policy' } })

    await expect(
      saveRoute({
        name: 'Unauthorized',
        creatorEmail: 'outsider@example.com',
        startPoint: START,
        endPoint: END,
        waypoints: [],
      })
    ).rejects.toMatchObject({ message: 'new row violates row-level security policy' })
  })

  it('throws when supabase returns a network error', async () => {
    mockInsert({ data: null, error: { message: 'connection refused' } })

    await expect(
      saveRoute({
        name: 'Any Route',
        creatorEmail: 'rider@example.com',
        startPoint: START,
        endPoint: END,
        waypoints: [],
      })
    ).rejects.toMatchObject({ message: 'connection refused' })
  })
})

// ── listSavedRoutes ───────────────────────────────────────────────────────────

describe('listSavedRoutes', () => {
  function mockSelect(result: { data: unknown; error: unknown }, email = 'rider@example.com') {
    mockSession(email)
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue(result),
        }),
      }),
    } as unknown as ReturnType<typeof supabase.from>)
  }

  it('returns saved routes ordered by most recent first', async () => {
    const routes = [SAVED_ROUTE, { ...SAVED_ROUTE, id: 'def-456', name: 'Afternoon Loop' }]
    mockSelect({ data: routes, error: null })

    const result = await listSavedRoutes()

    expect(result).toEqual(routes)
    expect(supabase.from).toHaveBeenCalledWith('routes')
  })

  it('requests descending order by created_at', async () => {
    mockSession()
    const orderMock = vi.fn().mockResolvedValue({ data: [], error: null })
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({ order: orderMock }),
      }),
    } as unknown as ReturnType<typeof supabase.from>)

    await listSavedRoutes()

    expect(orderMock).toHaveBeenCalledWith('created_at', { ascending: false })
  })

  it('filters routes by the current user email', async () => {
    mockSession('specific@example.com')
    const eqMock = vi.fn().mockReturnValue({
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
    })
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({ eq: eqMock }),
    } as unknown as ReturnType<typeof supabase.from>)

    await listSavedRoutes()

    expect(eqMock).toHaveBeenCalledWith('creator_email', 'specific@example.com')
  })

  it('returns an empty array when there is no active session', async () => {
    mockSession(null)

    const result = await listSavedRoutes()
    expect(result).toEqual([])
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('returns an empty array when there are no saved routes', async () => {
    mockSelect({ data: [], error: null })

    const result = await listSavedRoutes()
    expect(result).toEqual([])
  })

  it('returns an empty array when supabase data is null', async () => {
    mockSelect({ data: null, error: null })

    const result = await listSavedRoutes()
    expect(result).toEqual([])
  })

  it('throws when supabase returns an error', async () => {
    mockSelect({ data: null, error: { message: 'connection refused' } })

    await expect(listSavedRoutes()).rejects.toMatchObject({ message: 'connection refused' })
  })
})
