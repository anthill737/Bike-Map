import { useEffect, useState } from 'react'
import { listSavedRoutes, type SavedRoute } from '../lib/routes'

interface SavedRoutesPanelProps {
  onLoadRoute: (route: SavedRoute) => void
  refreshTrigger: number
}

function errorToMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code: unknown }).code)
    if (code === '42P01') {
      return 'Routes table not found — run Migration 3 in the Supabase SQL Editor (see RUN.md Step 5).'
    }
    if (code === '42501') {
      return 'Permission denied — confirm your email is in the invites table (see RUN.md).'
    }
  }
  return 'Could not load saved routes.'
}

export default function SavedRoutesPanel({ onLoadRoute, refreshTrigger }: SavedRoutesPanelProps) {
  const [routes, setRoutes] = useState<SavedRoute[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
    <div className="saved-routes-panel" data-testid="saved-routes-panel">
      <div className="saved-routes-header">
        <span className="saved-routes-title">Saved Routes</span>
      </div>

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
    </div>
  )
}
