import { useState, useRef, useEffect } from 'react'
import { searchNominatim, type NominatimResult } from '../lib/nominatim'
import type { RouteResult, RouteError } from '../lib/graphhopper'
import { metersToMiles, msToHumanTime, metersToFeet } from '../lib/graphhopper'
import { formatDetourSummary } from '../lib/detour'

export type PlacementMode = 'start' | 'end' | 'waypoint'

export interface RoutePoint {
  lat: number
  lng: number
  label: string
  source?: 'manual' | 'amenity'
}

interface RoutePlanPanelProps {
  placementMode: PlacementMode
  routeStart: RoutePoint | null
  routeEnd: RoutePoint | null
  routeWaypoints: RoutePoint[]
  onSetMode: (mode: PlacementMode) => void
  onPlacePoint: (point: RoutePoint) => void
  onClear: () => void
  isRouting?: boolean
  routeResult?: RouteResult | null
  routeError?: RouteError | null
  onRemoveWaypoint?: (index: number) => void
  amenityDetourBase?: { distanceMeters: number; durationMs: number } | null
  onSaveRoute?: () => void
}

const MODE_HINT: Record<PlacementMode, string> = {
  start: 'Click map, search, or use GPS to set Start.',
  end: 'Click map, search, or use GPS to set End.',
  waypoint: 'Click map, search, or use GPS to add a Waypoint.',
}

const SEARCH_DEBOUNCE_MS = 350

export default function RoutePlanPanel({
  placementMode,
  routeStart,
  routeEnd,
  routeWaypoints,
  onSetMode,
  onPlacePoint,
  onClear,
  isRouting = false,
  routeResult = null,
  routeError = null,
  onRemoveWaypoint,
  amenityDetourBase = null,
  onSaveRoute,
}: RoutePlanPanelProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<NominatimResult[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const [geoError, setGeoError] = useState<string | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Collapse by default on narrow screens so the map isn't obscured.
  const [isCollapsed, setIsCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 600
  )

  // Reset search when mode changes
  useEffect(() => {
    setSearchQuery('')
    setSearchResults([])
    setShowDropdown(false)
    setGeoError(null)
  }, [placementMode])

  function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
    const value = e.target.value
    setSearchQuery(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)

    if (value.length < 3) {
      setSearchResults([])
      setShowDropdown(false)
      return
    }

    debounceRef.current = setTimeout(async () => {
      setIsSearching(true)
      try {
        const results = await searchNominatim(value)
        setSearchResults(results)
        setShowDropdown(results.length > 0)
      } catch {
        setSearchResults([])
        setShowDropdown(false)
      } finally {
        setIsSearching(false)
      }
    }, SEARCH_DEBOUNCE_MS)
  }

  function handleSelectResult(result: NominatimResult) {
    onPlacePoint({
      lat: parseFloat(result.lat),
      lng: parseFloat(result.lon),
      label: result.display_name,
    })
    setSearchQuery('')
    setSearchResults([])
    setShowDropdown(false)
  }

  function handleUseMyLocation() {
    setGeoError(null)
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported by your browser.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onPlacePoint({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: 'My location',
        })
      },
      (err) => {
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location access denied. Allow location access in your browser settings.'
            : `Could not get location: ${err.message}`
        )
      }
    )
  }

  const hasAnyPoint = routeStart !== null || routeEnd !== null || routeWaypoints.length > 0

  function truncate(s: string, max = 38): string {
    return s.length > max ? s.slice(0, max) + '…' : s
  }

  return (
    <div
      className={`route-panel${isCollapsed ? ' route-panel--collapsed' : ''}`}
      data-testid="route-panel"
    >
      <div className="route-panel-header">
        <span className="route-panel-title">
          Route Planner
          {isCollapsed && (
            <>
              {routeStart && (
                <span className="route-status-dot route-status-dot--start" title={routeStart.label}>S</span>
              )}
              {routeEnd && (
                <span className="route-status-dot route-status-dot--end" title={routeEnd.label}>E</span>
              )}
              {routeWaypoints.length > 0 && (
                <span className="route-status-dot route-status-dot--wp">{routeWaypoints.length}</span>
              )}
            </>
          )}
        </span>
        <div className="route-panel-header-btns">
          {hasAnyPoint && (
            <button
              className="route-clear-btn"
              onClick={onClear}
              aria-label="Clear route"
              data-testid="route-clear-btn"
            >
              Clear
            </button>
          )}
          <button
            className="route-collapse-btn"
            onClick={() => setIsCollapsed(v => !v)}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? 'Expand route planner' : 'Collapse route planner'}
            data-testid="route-collapse-btn"
          >
            {isCollapsed ? '▼' : '▲'}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <>
          <div className="route-mode-tabs" role="tablist" aria-label="Placement mode">
            {(['start', 'end', 'waypoint'] as PlacementMode[]).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={placementMode === m}
                className={`route-mode-tab${placementMode === m ? ' active' : ''}`}
                onClick={() => onSetMode(m)}
                data-testid={`route-mode-${m}`}
              >
                {m === 'start' ? 'Start' : m === 'end' ? 'End' : 'Waypoint'}
              </button>
            ))}
          </div>

          <p className="route-mode-hint">{MODE_HINT[placementMode]}</p>

          <div className="route-search-container">
            <div className="route-search-row">
              <input
                type="text"
                className="route-search-input"
                placeholder="Search address…"
                value={searchQuery}
                onChange={handleSearchChange}
                onFocus={() => searchResults.length > 0 && setShowDropdown(true)}
                onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
                aria-label="Address search"
                aria-autocomplete="list"
                aria-expanded={showDropdown}
                data-testid="route-search-input"
              />
              <button
                className="route-geo-btn"
                onClick={handleUseMyLocation}
                title="Use my current location as route point"
                aria-label="Use my location"
                data-testid="route-geo-btn"
              >
                GPS
              </button>
            </div>

            {isSearching && (
              <p className="route-search-status" aria-live="polite">Searching…</p>
            )}

            {showDropdown && searchResults.length > 0 && (
              <ul
                className="route-search-dropdown"
                role="listbox"
                aria-label="Address suggestions"
                data-testid="route-search-dropdown"
              >
                {searchResults.map((r) => (
                  <li
                    key={r.place_id}
                    className="route-search-result"
                    role="option"
                    onMouseDown={() => handleSelectResult(r)}
                  >
                    {r.display_name}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {geoError && (
            <p className="route-geo-error" role="alert" data-testid="route-geo-error">
              {geoError}
            </p>
          )}

          {hasAnyPoint && (
            <div className="route-points-list" data-testid="route-points-list">
              {routeStart && (
                <div className="route-point-item">
                  <span className="route-point-badge route-point-start">S</span>
                  <span className="route-point-label" title={routeStart.label}>
                    {truncate(routeStart.label)}
                  </span>
                </div>
              )}
              {routeEnd && (
                <div className="route-point-item">
                  <span className="route-point-badge route-point-end">E</span>
                  <span className="route-point-label" title={routeEnd.label}>
                    {truncate(routeEnd.label)}
                  </span>
                </div>
              )}
              {routeWaypoints.map((wp, i) => (
                <div key={i} className="route-point-item">
                  <span className="route-point-badge route-point-waypoint">{i + 1}</span>
                  <span className="route-point-label" title={wp.label}>
                    {truncate(wp.label)}
                  </span>
                  {onRemoveWaypoint && (
                    <button
                      className="route-remove-btn"
                      onClick={() => onRemoveWaypoint(i)}
                      aria-label={`Remove waypoint ${i + 1}`}
                      data-testid={`route-remove-waypoint-${i}`}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {isRouting && (
            <div className="route-loading" aria-live="polite" data-testid="route-loading">
              Computing route…
            </div>
          )}

          {routeError && !isRouting && (
            <div className="route-error-msg" role="alert" data-testid="route-error">
              {routeError.message}
            </div>
          )}

          {routeResult && !isRouting && (
            <>
              <div className="route-summary" data-testid="route-summary">
                <div className="route-summary-row">
                  <span className="route-summary-label">Distance</span>
                  <span className="route-summary-value" data-testid="route-summary-distance">
                    {metersToMiles(routeResult.distanceMeters).toFixed(1)} mi
                  </span>
                </div>
                <div className="route-summary-row">
                  <span className="route-summary-label">Est. time</span>
                  <span className="route-summary-value" data-testid="route-summary-time">
                    {msToHumanTime(routeResult.durationMs)}
                  </span>
                </div>
                <div className="route-summary-row">
                  <span className="route-summary-label">Elevation gain</span>
                  <span className="route-summary-value" data-testid="route-summary-elevation">
                    {Math.round(metersToFeet(routeResult.ascentMeters))} ft
                  </span>
                </div>
                {amenityDetourBase && (
                  <div className="route-summary-row route-detour-row" data-testid="route-detour">
                    <span className="route-summary-label">Detour</span>
                    <span className="route-summary-value route-detour-value" data-testid="route-detour-value">
                      {formatDetourSummary(amenityDetourBase, routeResult)}
                    </span>
                  </div>
                )}
              </div>

              {onSaveRoute && (
                <button
                  className="route-save-btn"
                  onClick={onSaveRoute}
                  data-testid="route-save-btn"
                >
                  Save route
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
