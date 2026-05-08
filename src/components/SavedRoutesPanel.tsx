import { useEffect, useState } from 'react'
import { listSavedRoutes, type SavedRoute } from '../lib/routes'

interface SavedRoutesPanelProps {
  onLoadRoute: (route: SavedRoute) => void
  refreshTrigger: number
}

function errorToMessage(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as Record<string, unknown>
    const code = 'code' in e ? String(e.code) : ''
    // supabase-js PostgrestError carries status in practice even if not in the TS type
    const status = 'status' in e && typeof e.status === 'number' ? e.status : 0
    const message = 'message' in e && typeof e.message === 'string' ? e.message.toLowerCase() : ''

    // Table doesn't exist — PostgreSQL 42P01, HTTP 404 from PostgREST, or message substring
    if (code === '42P01' || status === 404 || message.includes('does not exist') || message.includes('not found')) {
      return 'Routes table not found — run database-setup.sql in the Supabase SQL Editor (see RUN.md Step 5).'
    }
    if (code === '42501') {
      return 'Permission denied — sign out and sign back in, then try again.'
    }
    if (code === 'PGRST205') {
      return 'Schema cache out of date — sign out and sign back in to refresh.'
    }
  }
  return 'Could not load saved routes.'
}

export default function SavedRoutesPanel({ onLoadRoute, refreshTrigger }: SavedRoutesPanelProps) {
  const [routes, setRoutes] = useState<SavedRoute[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Always start collapsed — user can expand when needed
  const [isExpanded, setIsExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setError(null)

    listSavedRoutes()
      .then((data) => {
        if (!cancelled) setRoutes(data)
      })
      .catch((err) => {
        console.error('Failed to load saved routes:', err)
        if (!cancelled) setError(errorToMessage(err))
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [refreshTrigger])

  function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: '2-digit',
    })
  }

  return (
    <div
      className={`saved-routes-panel${isExpanded ? '' : ' saved-routes-panel--collapsed'}`}
      data-testid="saved-routes-panel"
    >
      <div className="saved-routes-header">
        <span className="saved-routes-title">
          Saved Routes
          {!isExpanded && routes.length > 0 && (
            <span className="saved-routes-count"> ({routes.length})</span>
          )}
          {!isExpanded && error && <span className="saved-routes-error-dot"> ⚠</span>}
        </span>
        <button
          className="saved-routes-toggle"
          onClick={() => setIsExpanded(v => !v)}
          aria-expanded={isExpanded}
          aria-label={isExpanded ? 'Collapse saved routes' : 'Expand saved routes'}
          data-testid="saved-routes-toggle"
        >
          {isExpanded ? '▲' : '▼'}
        </button>
      </div>

      {isExpanded && (
        <>
          {isLoading && (
            <p className="saved-routes-status" data-testid="saved-routes-loading">
              Loading…
            </p>
          )}

          {error && !isLoading && (
            <p className="saved-routes-status saved-routes-error" role="alert" data-testid="saved-routes-error">
              {error}
            </p>
          )}

          {!isLoading && !error && routes.length === 0 && (
            <p className="saved-routes-status saved-routes-empty" data-testid="saved-routes-empty">
              No saved routes yet.
            </p>
          )}

          {!isLoading && routes.length > 0 && (
            <ul className="saved-routes-list" data-testid="saved-routes-list">
              {routes.map((route) => (
                <li key={route.id} className="saved-route-item" data-testid={`saved-route-${route.id}`}>
                  <div className="saved-route-info">
                    <span className="saved-route-name" title={route.name}>
                      {route.name}
                    </span>
                    <span className="saved-route-meta">
                      {route.creator_email.split('@')[0]} · {formatDate(route.created_at)}
                    </span>
                  </div>
                  <button
                    className="saved-route-load-btn"
                    onClick={() => onLoadRoute(route)}
                    aria-label={`Load route: ${route.name}`}
                    data-testid={`load-route-${route.id}`}
                  >
                    Load
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
