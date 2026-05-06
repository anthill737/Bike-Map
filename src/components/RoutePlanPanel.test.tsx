// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import RoutePlanPanel from './RoutePlanPanel'
import type { RoutePoint, PlacementMode } from './RoutePlanPanel'
import type { RouteResult, RouteError } from '../lib/graphhopper'

vi.mock('../lib/nominatim', () => ({
  searchNominatim: vi.fn(),
}))

import { searchNominatim } from '../lib/nominatim'

const mockSearch = vi.mocked(searchNominatim)

const MOCK_RESULTS = [
  { place_id: 1, display_name: 'Chicago, IL, USA', lat: '41.8781', lon: '-87.6298' },
  { place_id: 2, display_name: 'Chicago Heights, IL', lat: '41.5061', lon: '-87.6353' },
]

const MOCK_ROUTE_RESULT: RouteResult = {
  coordinates: [[-87.6298, 41.8781], [-87.62, 41.886]],
  distanceMeters: 16093.44, // ~10 miles
  durationMs: 4320000,      // 1 h 12 min
  ascentMeters: 30.48,      // ~100 ft
}

function buildProps(overrides: Partial<Parameters<typeof RoutePlanPanel>[0]> = {}) {
  return {
    placementMode: 'start' as PlacementMode,
    routeStart: null,
    routeEnd: null,
    routeWaypoints: [] as RoutePoint[],
    onSetMode: vi.fn(),
    onPlacePoint: vi.fn(),
    onClear: vi.fn(),
    ...overrides,
  }
}

/** Advance fake timers and flush all async callbacks from the component. */
async function flushTimers() {
  await act(async () => {
    await vi.runAllTimersAsync()
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// ── Mode tabs ─────────────────────────────────────────────────────────────────

describe('mode tabs', () => {
  it('renders Start, End, and Waypoint tabs', () => {
    render(<RoutePlanPanel {...buildProps()} />)
    expect(screen.getByTestId('route-mode-start')).toBeTruthy()
    expect(screen.getByTestId('route-mode-end')).toBeTruthy()
    expect(screen.getByTestId('route-mode-waypoint')).toBeTruthy()
  })

  it('marks the active placement mode tab with "active" class', () => {
    render(<RoutePlanPanel {...buildProps({ placementMode: 'end' })} />)
    expect(screen.getByTestId('route-mode-end').className).toContain('active')
    expect(screen.getByTestId('route-mode-start').className).not.toContain('active')
    expect(screen.getByTestId('route-mode-waypoint').className).not.toContain('active')
  })

  it('calls onSetMode with the clicked tab value', () => {
    const onSetMode = vi.fn()
    render(<RoutePlanPanel {...buildProps({ onSetMode })} />)
    fireEvent.click(screen.getByTestId('route-mode-waypoint'))
    expect(onSetMode).toHaveBeenCalledWith('waypoint')
  })
})

// ── Nominatim search ──────────────────────────────────────────────────────────

describe('address search', () => {
  it('does not call Nominatim when fewer than 3 characters are typed', async () => {
    render(<RoutePlanPanel {...buildProps()} />)
    fireEvent.change(screen.getByTestId('route-search-input'), { target: { value: 'Ch' } })
    await flushTimers()
    expect(mockSearch).not.toHaveBeenCalled()
  })

  it('shows dropdown with results after 3+ characters and debounce delay', async () => {
    mockSearch.mockResolvedValueOnce(MOCK_RESULTS)
    render(<RoutePlanPanel {...buildProps()} />)

    fireEvent.change(screen.getByTestId('route-search-input'), { target: { value: 'Chi' } })
    await flushTimers()

    expect(screen.getByTestId('route-search-dropdown')).toBeTruthy()
    expect(screen.getByText('Chicago, IL, USA')).toBeTruthy()
    expect(screen.getByText('Chicago Heights, IL')).toBeTruthy()
  })

  it('calls onPlacePoint with correct coords when a result is selected', async () => {
    const onPlacePoint = vi.fn()
    mockSearch.mockResolvedValueOnce(MOCK_RESULTS)
    render(<RoutePlanPanel {...buildProps({ onPlacePoint })} />)

    fireEvent.change(screen.getByTestId('route-search-input'), { target: { value: 'Chi' } })
    await flushTimers()

    fireEvent.mouseDown(screen.getByText('Chicago, IL, USA'))

    expect(onPlacePoint).toHaveBeenCalledWith({
      lat: 41.8781,
      lng: -87.6298,
      label: 'Chicago, IL, USA',
    })
  })

  it('hides dropdown after a result is selected', async () => {
    mockSearch.mockResolvedValueOnce(MOCK_RESULTS)
    render(<RoutePlanPanel {...buildProps()} />)

    fireEvent.change(screen.getByTestId('route-search-input'), { target: { value: 'Chi' } })
    await flushTimers()
    expect(screen.getByTestId('route-search-dropdown')).toBeTruthy()

    fireEvent.mouseDown(screen.getByText('Chicago, IL, USA'))

    expect(screen.queryByTestId('route-search-dropdown')).toBeNull()
  })

  it('does not show dropdown when Nominatim returns no results', async () => {
    mockSearch.mockResolvedValueOnce([])
    render(<RoutePlanPanel {...buildProps()} />)

    fireEvent.change(screen.getByTestId('route-search-input'), { target: { value: 'xyzzy' } })
    await flushTimers()

    expect(mockSearch).toHaveBeenCalled()
    expect(screen.queryByTestId('route-search-dropdown')).toBeNull()
  })
})

// ── Geolocation ───────────────────────────────────────────────────────────────

describe('geolocation', () => {
  it('calls onPlacePoint with device coordinates on success', () => {
    const onPlacePoint = vi.fn()
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition: vi.fn((success) => {
          success({ coords: { latitude: 41.8781, longitude: -87.6298 } })
        }),
      },
      configurable: true,
    })

    render(<RoutePlanPanel {...buildProps({ onPlacePoint })} />)
    fireEvent.click(screen.getByTestId('route-geo-btn'))

    expect(onPlacePoint).toHaveBeenCalledWith({
      lat: 41.8781,
      lng: -87.6298,
      label: 'My location',
    })
  })

  it('shows a readable error when location permission is denied', () => {
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition: vi.fn((_success, error) => {
          error({ code: 1, PERMISSION_DENIED: 1, message: 'User denied Geolocation' })
        }),
      },
      configurable: true,
    })

    render(<RoutePlanPanel {...buildProps()} />)
    fireEvent.click(screen.getByTestId('route-geo-btn'))

    const errorEl = screen.getByTestId('route-geo-error')
    expect(errorEl.textContent).toContain('Location access denied')
  })

  it('shows a readable error when geolocation fails for another reason', () => {
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition: vi.fn((_success, error) => {
          error({ code: 2, PERMISSION_DENIED: 1, message: 'Position unavailable' })
        }),
      },
      configurable: true,
    })

    render(<RoutePlanPanel {...buildProps()} />)
    fireEvent.click(screen.getByTestId('route-geo-btn'))

    const errorEl = screen.getByTestId('route-geo-error')
    expect(errorEl.textContent).toContain('Position unavailable')
  })

  it('shows an error when geolocation is not supported by the browser', () => {
    Object.defineProperty(navigator, 'geolocation', {
      value: undefined,
      configurable: true,
    })

    render(<RoutePlanPanel {...buildProps()} />)
    fireEvent.click(screen.getByTestId('route-geo-btn'))

    const errorEl = screen.getByTestId('route-geo-error')
    expect(errorEl.textContent).toContain('not supported')
  })
})

// ── Clear button ──────────────────────────────────────────────────────────────

describe('clear button', () => {
  it('is not rendered when there are no route points', () => {
    render(<RoutePlanPanel {...buildProps()} />)
    expect(screen.queryByTestId('route-clear-btn')).toBeNull()
  })

  it('is rendered and clickable when a Start point exists', () => {
    const onClear = vi.fn()
    const start: RoutePoint = { lat: 41.878, lng: -87.629, label: 'Start' }
    render(<RoutePlanPanel {...buildProps({ routeStart: start, onClear })} />)

    const btn = screen.getByTestId('route-clear-btn')
    expect(btn).toBeTruthy()
    fireEvent.click(btn)
    expect(onClear).toHaveBeenCalled()
  })

  it('is rendered when only waypoints exist', () => {
    const waypoints: RoutePoint[] = [{ lat: 41.89, lng: -87.61, label: 'Via' }]
    render(<RoutePlanPanel {...buildProps({ routeWaypoints: waypoints })} />)
    expect(screen.getByTestId('route-clear-btn')).toBeTruthy()
  })
})

// ── Route points list ─────────────────────────────────────────────────────────

describe('route points list', () => {
  it('is not rendered when there are no points', () => {
    render(<RoutePlanPanel {...buildProps()} />)
    expect(screen.queryByTestId('route-points-list')).toBeNull()
  })

  it('displays Start, End, and Waypoint labels when all are set', () => {
    const start: RoutePoint = { lat: 41.878, lng: -87.629, label: 'Lincoln Park' }
    const end: RoutePoint = { lat: 41.9, lng: -87.6, label: 'Wicker Park' }
    const waypoints: RoutePoint[] = [{ lat: 41.89, lng: -87.61, label: 'Logan Square' }]

    render(
      <RoutePlanPanel
        {...buildProps({ routeStart: start, routeEnd: end, routeWaypoints: waypoints })}
      />
    )

    const list = screen.getByTestId('route-points-list')
    expect(list.textContent).toContain('Lincoln Park')
    expect(list.textContent).toContain('Wicker Park')
    expect(list.textContent).toContain('Logan Square')
  })

  it('shows the S badge for Start and E badge for End', () => {
    const start: RoutePoint = { lat: 41.878, lng: -87.629, label: 'Start Point' }
    const end: RoutePoint = { lat: 41.9, lng: -87.6, label: 'End Point' }

    render(<RoutePlanPanel {...buildProps({ routeStart: start, routeEnd: end })} />)

    const badges = document.querySelectorAll('.route-point-badge')
    const texts = Array.from(badges).map(b => b.textContent)
    expect(texts).toContain('S')
    expect(texts).toContain('E')
  })
})

// ── Waypoint removal ──────────────────────────────────────────────────────────

describe('waypoint removal', () => {
  it('shows remove button for each waypoint when onRemoveWaypoint is provided', () => {
    const waypoints: RoutePoint[] = [
      { lat: 41.89, lng: -87.61, label: 'Stop 1' },
      { lat: 41.895, lng: -87.615, label: 'Stop 2' },
    ]
    render(
      <RoutePlanPanel
        {...buildProps({ routeWaypoints: waypoints, onRemoveWaypoint: vi.fn() })}
      />
    )
    expect(screen.getByTestId('route-remove-waypoint-0')).toBeTruthy()
    expect(screen.getByTestId('route-remove-waypoint-1')).toBeTruthy()
  })

  it('calls onRemoveWaypoint with the correct index when remove is clicked', () => {
    const onRemoveWaypoint = vi.fn()
    const waypoints: RoutePoint[] = [
      { lat: 41.89, lng: -87.61, label: 'Stop 1' },
      { lat: 41.895, lng: -87.615, label: 'Stop 2' },
    ]
    render(
      <RoutePlanPanel
        {...buildProps({ routeWaypoints: waypoints, onRemoveWaypoint })}
      />
    )
    fireEvent.click(screen.getByTestId('route-remove-waypoint-1'))
    expect(onRemoveWaypoint).toHaveBeenCalledWith(1)
  })

  it('does not show remove buttons when onRemoveWaypoint is not provided', () => {
    const waypoints: RoutePoint[] = [{ lat: 41.89, lng: -87.61, label: 'Stop 1' }]
    render(<RoutePlanPanel {...buildProps({ routeWaypoints: waypoints })} />)
    expect(screen.queryByTestId('route-remove-waypoint-0')).toBeNull()
  })
})

// ── Route loading state ───────────────────────────────────────────────────────

describe('routing loading state', () => {
  it('shows loading indicator when isRouting is true', () => {
    render(<RoutePlanPanel {...buildProps({ isRouting: true })} />)
    expect(screen.getByTestId('route-loading')).toBeTruthy()
    expect(screen.getByTestId('route-loading').textContent).toContain('Computing route')
  })

  it('hides summary when isRouting is true even if routeResult is present', () => {
    render(
      <RoutePlanPanel
        {...buildProps({ isRouting: true, routeResult: MOCK_ROUTE_RESULT })}
      />
    )
    expect(screen.queryByTestId('route-summary')).toBeNull()
    expect(screen.getByTestId('route-loading')).toBeTruthy()
  })
})

// ── Route summary panel ───────────────────────────────────────────────────────

describe('route summary panel', () => {
  it('is not rendered when routeResult is null', () => {
    render(<RoutePlanPanel {...buildProps()} />)
    expect(screen.queryByTestId('route-summary')).toBeNull()
  })

  it('shows distance in miles', () => {
    render(<RoutePlanPanel {...buildProps({ routeResult: MOCK_ROUTE_RESULT })} />)
    const distanceEl = screen.getByTestId('route-summary-distance')
    expect(distanceEl.textContent).toContain('10.0 mi')
  })

  it('shows estimated time', () => {
    render(<RoutePlanPanel {...buildProps({ routeResult: MOCK_ROUTE_RESULT })} />)
    const timeEl = screen.getByTestId('route-summary-time')
    expect(timeEl.textContent).toBe('1 h 12 min')
  })

  it('shows elevation gain in feet', () => {
    render(<RoutePlanPanel {...buildProps({ routeResult: MOCK_ROUTE_RESULT })} />)
    const elevEl = screen.getByTestId('route-summary-elevation')
    // 30.48 meters = 100 feet
    expect(elevEl.textContent).toContain('100 ft')
  })
})

// ── Route error display ───────────────────────────────────────────────────────

describe('route error display', () => {
  it('is not rendered when routeError is null', () => {
    render(<RoutePlanPanel {...buildProps()} />)
    expect(screen.queryByTestId('route-error')).toBeNull()
  })

  it('shows the human-readable error message', () => {
    const err: RouteError = {
      kind: 'no_route',
      message: 'No route found between these points. Try different locations.',
    }
    render(<RoutePlanPanel {...buildProps({ routeError: err })} />)
    const errorEl = screen.getByTestId('route-error')
    expect(errorEl.textContent).toContain('No route found')
  })

  it('shows rate limit error message', () => {
    const err: RouteError = {
      kind: 'rate_limit',
      message: 'Too many routing requests. Please wait a moment and try again.',
    }
    render(<RoutePlanPanel {...buildProps({ routeError: err })} />)
    const errorEl = screen.getByTestId('route-error')
    expect(errorEl.textContent).toContain('Too many routing requests')
  })

  it('hides error when isRouting is true', () => {
    const err: RouteError = { kind: 'other', message: 'Some error' }
    render(<RoutePlanPanel {...buildProps({ routeError: err, isRouting: true })} />)
    expect(screen.queryByTestId('route-error')).toBeNull()
  })
})

// ── Detour Distance display ───────────────────────────────────────────────────

describe('detour distance', () => {
  // Base route: 10 miles, 1h12min
  const DETOUR_BASE = {
    distanceMeters: 16093.44,
    durationMs: 4320000,
  }

  // Route after adding amenity waypoint: 11 miles, 1h18min (+1 mi, +6 min)
  const ROUTE_WITH_DETOUR: RouteResult = {
    coordinates: [[-87.6298, 41.8781], [-87.615, 41.883], [-87.62, 41.886]],
    distanceMeters: 16093.44 + 1609.344,
    durationMs: 4320000 + 360000,
    ascentMeters: 30.48,
  }

  it('does not show detour row when amenityDetourBase is null', () => {
    render(<RoutePlanPanel {...buildProps({ routeResult: MOCK_ROUTE_RESULT })} />)
    expect(screen.queryByTestId('route-detour')).toBeNull()
  })

  it('does not show detour row when amenityDetourBase is null (explicit)', () => {
    render(
      <RoutePlanPanel
        {...buildProps({ routeResult: MOCK_ROUTE_RESULT, amenityDetourBase: null })}
      />
    )
    expect(screen.queryByTestId('route-detour')).toBeNull()
  })

  it('shows detour row with correct format when amenityDetourBase is set', () => {
    render(
      <RoutePlanPanel
        {...buildProps({
          routeResult: ROUTE_WITH_DETOUR,
          amenityDetourBase: DETOUR_BASE,
        })}
      />
    )
    const detourEl = screen.getByTestId('route-detour-value')
    expect(detourEl.textContent).toBe('Adds 1.0 mi / 6 min vs previous route')
  })

  it('shows detour row inside the route-summary block', () => {
    render(
      <RoutePlanPanel
        {...buildProps({
          routeResult: ROUTE_WITH_DETOUR,
          amenityDetourBase: DETOUR_BASE,
        })}
      />
    )
    expect(screen.getByTestId('route-summary')).toBeTruthy()
    expect(screen.getByTestId('route-detour')).toBeTruthy()
  })

  it('hides the detour row when isRouting is true', () => {
    render(
      <RoutePlanPanel
        {...buildProps({
          routeResult: ROUTE_WITH_DETOUR,
          amenityDetourBase: DETOUR_BASE,
          isRouting: true,
        })}
      />
    )
    expect(screen.queryByTestId('route-detour')).toBeNull()
    expect(screen.queryByTestId('route-summary')).toBeNull()
  })

  it('does not show detour row when routeResult is null even if amenityDetourBase is set', () => {
    render(
      <RoutePlanPanel
        {...buildProps({ routeResult: null, amenityDetourBase: DETOUR_BASE })}
      />
    )
    expect(screen.queryByTestId('route-detour')).toBeNull()
  })
})

// ── Save route button ─────────────────────────────────────────────────────────

describe('save route button', () => {
  it('is not rendered when routeResult is null', () => {
    render(<RoutePlanPanel {...buildProps({ onSaveRoute: vi.fn() })} />)
    expect(screen.queryByTestId('route-save-btn')).toBeNull()
  })

  it('is not rendered when isRouting is true even if routeResult is present', () => {
    render(
      <RoutePlanPanel
        {...buildProps({ routeResult: MOCK_ROUTE_RESULT, isRouting: true, onSaveRoute: vi.fn() })}
      />
    )
    expect(screen.queryByTestId('route-save-btn')).toBeNull()
  })

  it('is not rendered when onSaveRoute prop is not provided', () => {
    render(<RoutePlanPanel {...buildProps({ routeResult: MOCK_ROUTE_RESULT })} />)
    expect(screen.queryByTestId('route-save-btn')).toBeNull()
  })

  it('is rendered when routeResult is set and onSaveRoute is provided', () => {
    render(
      <RoutePlanPanel
        {...buildProps({ routeResult: MOCK_ROUTE_RESULT, onSaveRoute: vi.fn() })}
      />
    )
    expect(screen.getByTestId('route-save-btn')).toBeTruthy()
    expect(screen.getByTestId('route-save-btn').textContent).toBe('Save route')
  })

  it('calls onSaveRoute when the Save route button is clicked', () => {
    const onSaveRoute = vi.fn()
    render(
      <RoutePlanPanel
        {...buildProps({ routeResult: MOCK_ROUTE_RESULT, onSaveRoute })}
      />
    )
    fireEvent.click(screen.getByTestId('route-save-btn'))
    expect(onSaveRoute).toHaveBeenCalledOnce()
  })

  it('renders Save route button after the route summary', () => {
    render(
      <RoutePlanPanel
        {...buildProps({ routeResult: MOCK_ROUTE_RESULT, onSaveRoute: vi.fn() })}
      />
    )
    const panel = screen.getByTestId('route-panel')
    const summary = screen.getByTestId('route-summary')
    const saveBtn = screen.getByTestId('route-save-btn')
    // Summary should come before Save button in the DOM
    expect(panel.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(summary.compareDocumentPosition(saveBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
