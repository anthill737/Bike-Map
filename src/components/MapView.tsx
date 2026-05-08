import { useEffect, useRef, useState } from 'react'
import { Map as MapLibreMap, Marker, Popup } from 'maplibre-gl'
import type { GeoJSONSource, MapMouseEvent, MapGeoJSONFeature } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { fetchAmenities } from '../lib/overpass'
import type { AmenityType, Amenity } from '../lib/overpass'
import { fetchRoute } from '../lib/graphhopper'
import type { RouteResult, RouteError } from '../lib/graphhopper'
import { pushDetourSnapshot, popDetourSnapshot, peekDetourBase } from '../lib/detour'
import type { DetourSnapshot } from '../lib/detour'
import { saveRoute, type SavedRoute } from '../lib/routes'
import { fetchGroupAmenities, submitGroupAmenity } from '../lib/groupAmenities'
import type { GroupAmenity } from '../lib/groupAmenities'
import { OSM_AMENITY_LAYERS, GROUP_AMENITY_LAYERS } from '../lib/amenityIcons'
import {
  fetchAllActiveReports,
  submitReport,
  markFixed,
} from '../lib/reports'
import type { ActiveReportsMap } from '../lib/reports'
import RoutePlanPanel from './RoutePlanPanel'
import type { PlacementMode, RoutePoint } from './RoutePlanPanel'
import SavedRoutesPanel from './SavedRoutesPanel'
import AddGroupAmenityForm from './AddGroupAmenityForm'

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
const DEFAULT_CENTER: [number, number] = [-87.6298, 41.8781] // Chicago fallback
const DEFAULT_ZOOM = 13
const FETCH_DEBOUNCE_MS = 500

const AMENITY_LAYER_IDS = OSM_AMENITY_LAYERS.map(l => l.id)
const GROUP_AMENITY_LAYER_IDS = GROUP_AMENITY_LAYERS.map(l => l.id)

const TYPE_LABELS: Record<AmenityType, string> = {
  bathroom: 'Bathroom',
  water: 'Water Station',
  both: 'Combined Amenity',
}

function createRouteMarkerEl(type: 'start' | 'end' | 'waypoint', index?: number): HTMLElement {
  const el = document.createElement('div')
  el.className = `route-marker route-marker-${type}`
  el.textContent =
    type === 'start' ? 'S' : type === 'end' ? 'E' : String((index ?? 0) + 1)
  return el
}

function formatDaysAgo(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime()
  const days = Math.floor(diff / 86_400_000)
  if (days === 0) return 'today'
  if (days === 1) return '1 day ago'
  return `${days} days ago`
}

function reporterDisplayName(email: string): string {
  return email.split('@')[0]
}

function buildOSMAmenityFeatures(amenities: Amenity[], reports: ActiveReportsMap) {
  return amenities.map(a => {
    const report = reports.get(`osm:${a.id}`)
    return {
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [a.lng, a.lat] },
      properties: {
        amenityType: a.type,
        name: a.name ?? null,
        osmId: a.id,
        hasWarning: !!report,
        reporterEmail: report?.reporter_email ?? null,
        reportedAt: report?.created_at ?? null,
      },
    }
  })
}

function buildGroupAmenityFeatures(amenities: GroupAmenity[], reports: ActiveReportsMap) {
  return amenities.map(a => {
    const report = reports.get(`group:${a.id}`)
    return {
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [a.lng, a.lat] },
      properties: {
        amenityType: a.type,
        name: a.name ?? null,
        id: a.id,
        hasWarning: !!report,
        reporterEmail: report?.reporter_email ?? null,
        reportedAt: report?.created_at ?? null,
      },
    }
  })
}

interface ReportTarget {
  amenityType: 'osm' | 'group'
  osmId: string | null
  groupAmenityId: string | null
  name: string | null
  type: AmenityType
}

interface MapViewProps {
  session: Session
  isAdmin?: boolean
  onManageInvites?: () => void
}

function MapView({ session, isAdmin = false, onManageInvites }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const popupRef = useRef<Popup | null>(null)
  const [isMapLoaded, setIsMapLoaded] = useState(false)

  // Route state
  const [routeStart, setRouteStart] = useState<RoutePoint | null>(null)
  const [routeEnd, setRouteEnd] = useState<RoutePoint | null>(null)
  const [routeWaypoints, setRouteWaypoints] = useState<RoutePoint[]>([])
  const [placementMode, setPlacementMode] = useState<PlacementMode>('start')

  // Routing state
  const [isRouting, setIsRouting] = useState(false)
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null)
  const [routeError, setRouteError] = useState<RouteError | null>(null)
  const routeRequestIdRef = useRef(0)

  const [amenityDetourStack, setAmenityDetourStack] = useState<DetourSnapshot[]>([])
  const amenityDetourBase = peekDetourBase(amenityDetourStack)

  // Save route dialog state
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [saveRouteName, setSaveRouteName] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const [savedRoutesRefreshTrigger, setSavedRoutesRefreshTrigger] = useState(0)

  // OSM Amenity state — updated by Overpass fetches
  const [osmAmenities, setOsmAmenities] = useState<Amenity[]>([])
  const [osmFetchError, setOsmFetchError] = useState<string | null>(null)
  const [isLoadingAmenities, setIsLoadingAmenities] = useState(false)

  // Group Amenity state
  const [groupAmenities, setGroupAmenities] = useState<GroupAmenity[]>([])
  const [groupAmenitiesRefreshTrigger, setGroupAmenitiesRefreshTrigger] = useState(0)
  const [showAddAmenityForm, setShowAddAmenityForm] = useState(false)
  const [addAmenityLat, setAddAmenityLat] = useState(DEFAULT_CENTER[1])
  const [addAmenityLng, setAddAmenityLng] = useState(DEFAULT_CENTER[0])
  const [isSubmittingAmenity, setIsSubmittingAmenity] = useState(false)
  const [amenitySubmitError, setAmenitySubmitError] = useState<string | null>(null)
  const addAmenityMarkerRef = useRef<Marker | null>(null)

  // Out-of-Order Report state
  const [activeReports, setActiveReports] = useState<ActiveReportsMap>(new globalThis.Map())
  const [activeReportsRefreshTrigger, setActiveReportsRefreshTrigger] = useState(0)
  const [showReportForm, setShowReportForm] = useState(false)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const [reportNote, setReportNote] = useState('')
  const [isSubmittingReport, setIsSubmittingReport] = useState(false)
  const [reportSubmitError, setReportSubmitError] = useState<string | null>(null)

  // Geolocation state — used by "Locate" header button
  const [isLocating, setIsLocating] = useState(false)
  const [locateError, setLocateError] = useState<string | null>(null)

  // Refs kept in sync each render so map event handlers always read current values
  const placementModeRef = useRef<PlacementMode>('start')
  placementModeRef.current = placementMode

  const routeExistsRef = useRef(false)
  routeExistsRef.current = routeStart !== null && routeEnd !== null

  const showAddAmenityFormRef = useRef(false)
  showAddAmenityFormRef.current = showAddAmenityForm

  // Route marker refs
  const startMarkerRef = useRef<Marker | null>(null)
  const endMarkerRef = useRef<Marker | null>(null)
  const waypointMarkersRef = useRef<Marker[]>([])

  // Ref to scheduleAmenityFetch so JSX retry button can call it
  const scheduleAmenityFetchRef = useRef<(() => void) | null>(null)

  const placePointRef = useRef<(p: RoutePoint) => void>(null!)
  placePointRef.current = (point: RoutePoint) => {
    const mode = placementModeRef.current
    if (mode === 'start') {
      setRouteStart(point)
      setPlacementMode('end')
    } else if (mode === 'end') {
      setRouteEnd(point)
      setPlacementMode('waypoint')
    } else {
      setRouteWaypoints(prev => [...prev, point])
    }
  }

  const addAmenityToRouteRef = useRef<(lat: number, lng: number, name: string | null, amenityType: AmenityType) => void>(null!)
  addAmenityToRouteRef.current = (lat, lng, name, amenityType) => {
    setAmenityDetourStack(prev => pushDetourSnapshot(prev, routeResult))
    const label = name ?? TYPE_LABELS[amenityType]
    setRouteWaypoints(prev => [...prev, { lat, lng, label, source: 'amenity' }])
  }

  const openReportFormRef = useRef<(target: ReportTarget) => void>(null!)
  openReportFormRef.current = (target: ReportTarget) => {
    setReportTarget(target)
    setReportNote('')
    setReportSubmitError(null)
    setShowReportForm(true)
    popupRef.current?.remove()
    popupRef.current = null
  }

  const markFixedActionRef = useRef<(amenityType: 'osm' | 'group', osmId: string | null, groupAmenityId: string | null, btn: HTMLButtonElement) => void>(null!)
  markFixedActionRef.current = async (amenityType, osmId, groupAmenityId, btn) => {
    btn.textContent = 'Fixing…'
    btn.disabled = true
    try {
      await markFixed(amenityType, osmId, groupAmenityId)
      setActiveReportsRefreshTrigger(prev => prev + 1)
    } catch (err) {
      console.error('Failed to mark amenity as fixed:', err)
      btn.textContent = 'Mark fixed'
      btn.disabled = false
      return
    }
    popupRef.current?.remove()
    popupRef.current = null
  }

  // ── Map initialisation ────────────────────────────────────────────────────

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = new MapLibreMap({
      container: containerRef.current,
      style: STYLE_URL,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
    })

    mapRef.current = map

    let debounceTimer: ReturnType<typeof setTimeout> | null = null
    // Stale-request guard: only the most-recent Overpass fetch may update state.
    let osmFetchSeq = 0

    async function loadOSMAmenities() {
      const seqId = ++osmFetchSeq
      setOsmFetchError(null)
      setIsLoadingAmenities(true)
      const bounds = map.getBounds()
      if (!bounds) {
        setIsLoadingAmenities(false)
        return
      }

      try {
        const amenities = await fetchAmenities({
          south: bounds.getSouth(),
          west: bounds.getWest(),
          north: bounds.getNorth(),
          east: bounds.getEast(),
        })

        // Discard if a newer fetch has already started or completed.
        if (seqId !== osmFetchSeq) return
        if (!map.getSource('amenities')) return

        if (containerRef.current) {
          containerRef.current.setAttribute('data-amenity-count', String(amenities.length))
        }
        setOsmAmenities(amenities)
      } catch (err) {
        if (seqId !== osmFetchSeq) return
        console.error('Failed to load OSM amenities:', err)
        setOsmFetchError('Could not load public amenities. Check your connection — pan or zoom the map to retry.')
      } finally {
        if (seqId === osmFetchSeq) setIsLoadingAmenities(false)
      }
    }

    function scheduleAmenityFetch() {
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(loadOSMAmenities, FETCH_DEBOUNCE_MS)
    }

    // Expose to JSX retry button and locate handler
    scheduleAmenityFetchRef.current = scheduleAmenityFetch

    function buildAmenityPopupEl(
      name: string | null,
      amenityType: AmenityType,
      coords: [number, number],
      osmId: string,
      hasWarning: boolean,
      reporterEmail: string | null,
      reportedAt: string | null,
    ): HTMLElement {
      const container = document.createElement('div')
      container.className = 'amenity-popup'

      if (hasWarning && reporterEmail && reportedAt) {
        const badge = document.createElement('p')
        badge.className = 'popup-warning-badge'
        badge.setAttribute('data-testid', 'warning-badge')
        badge.textContent = `⚠️ reported broken ${formatDaysAgo(reportedAt)} by ${reporterDisplayName(reporterEmail)}`
        container.appendChild(badge)
      }

      if (name) {
        const nameEl = document.createElement('p')
        nameEl.className = 'popup-name'
        nameEl.textContent = name
        container.appendChild(nameEl)
      }

      const typeEl = document.createElement('p')
      typeEl.className = 'popup-type'
      typeEl.textContent = TYPE_LABELS[amenityType]
      container.appendChild(typeEl)

      if (routeExistsRef.current) {
        const addBtn = document.createElement('button')
        addBtn.className = 'popup-add-route-btn'
        addBtn.textContent = 'Add to route'
        addBtn.setAttribute('data-testid', 'popup-add-route-btn')
        addBtn.addEventListener('click', () => {
          addAmenityToRouteRef.current(coords[1], coords[0], name, amenityType)
          popupRef.current?.remove()
          popupRef.current = null
        })
        container.appendChild(addBtn)
      }

      const reportBtn = document.createElement('button')
      reportBtn.className = 'popup-report-btn'
      reportBtn.textContent = 'Report broken'
      reportBtn.setAttribute('data-testid', 'popup-report-btn')
      reportBtn.addEventListener('click', () => {
        openReportFormRef.current({ amenityType: 'osm', osmId, groupAmenityId: null, name, type: amenityType })
      })
      container.appendChild(reportBtn)

      if (hasWarning) {
        const fixBtn = document.createElement('button')
        fixBtn.className = 'popup-mark-fixed-btn'
        fixBtn.textContent = 'Mark fixed'
        fixBtn.setAttribute('data-testid', 'popup-mark-fixed-btn')
        fixBtn.addEventListener('click', () => {
          markFixedActionRef.current('osm', osmId, null, fixBtn)
        })
        container.appendChild(fixBtn)
      }

      return container
    }

    function buildGroupAmenityPopupEl(
      name: string | null,
      amenityType: AmenityType,
      coords: [number, number],
      groupAmenityId: string,
      hasWarning: boolean,
      reporterEmail: string | null,
      reportedAt: string | null,
    ): HTMLElement {
      const container = document.createElement('div')
      container.className = 'amenity-popup'

      if (hasWarning && reporterEmail && reportedAt) {
        const badge = document.createElement('p')
        badge.className = 'popup-warning-badge'
        badge.setAttribute('data-testid', 'warning-badge')
        badge.textContent = `⚠️ reported broken ${formatDaysAgo(reportedAt)} by ${reporterDisplayName(reporterEmail)}`
        container.appendChild(badge)
      }

      const groupBadge = document.createElement('span')
      groupBadge.className = 'group-amenity-badge'
      groupBadge.textContent = 'Group'
      container.appendChild(groupBadge)

      if (name) {
        const nameEl = document.createElement('p')
        nameEl.className = 'popup-name'
        nameEl.textContent = name
        container.appendChild(nameEl)
      }

      const typeEl = document.createElement('p')
      typeEl.className = 'popup-type'
      typeEl.textContent = TYPE_LABELS[amenityType]
      container.appendChild(typeEl)

      if (routeExistsRef.current) {
        const addBtn = document.createElement('button')
        addBtn.className = 'popup-add-route-btn'
        addBtn.textContent = 'Add to route'
        addBtn.setAttribute('data-testid', 'popup-add-route-btn')
        addBtn.addEventListener('click', () => {
          addAmenityToRouteRef.current(coords[1], coords[0], name, amenityType)
          popupRef.current?.remove()
          popupRef.current = null
        })
        container.appendChild(addBtn)
      }

      const reportBtn = document.createElement('button')
      reportBtn.className = 'popup-report-btn'
      reportBtn.textContent = 'Report broken'
      reportBtn.setAttribute('data-testid', 'popup-report-btn')
      reportBtn.addEventListener('click', () => {
        openReportFormRef.current({ amenityType: 'group', osmId: null, groupAmenityId, name, type: amenityType })
      })
      container.appendChild(reportBtn)

      if (hasWarning) {
        const fixBtn = document.createElement('button')
        fixBtn.className = 'popup-mark-fixed-btn'
        fixBtn.textContent = 'Mark fixed'
        fixBtn.setAttribute('data-testid', 'popup-mark-fixed-btn')
        fixBtn.addEventListener('click', () => {
          markFixedActionRef.current('group', null, groupAmenityId, fixBtn)
        })
        container.appendChild(fixBtn)
      }

      return container
    }

    function handleAmenityClick(e: MapMouseEvent & { features?: MapGeoJSONFeature[] }) {
      const feature = e.features?.[0]
      if (!feature || feature.geometry.type !== 'Point') return

      const coords = feature.geometry.coordinates as [number, number]
      const amenityType = feature.properties?.amenityType as AmenityType
      const name: string | null = feature.properties?.name ?? null
      const osmId: string = feature.properties?.osmId ?? ''
      const hasWarning: boolean = feature.properties?.hasWarning === true
      const reporterEmail: string | null = feature.properties?.reporterEmail ?? null
      const reportedAt: string | null = feature.properties?.reportedAt ?? null

      if (popupRef.current) {
        popupRef.current.remove()
        popupRef.current = null
      }

      const popup = new Popup({ closeButton: true, closeOnClick: false })
        .setLngLat(coords)
        .setDOMContent(buildAmenityPopupEl(name, amenityType, coords, osmId, hasWarning, reporterEmail, reportedAt))
        .addTo(map)

      popup.on('close', () => { popupRef.current = null })
      popupRef.current = popup
    }

    function handleGroupAmenityClick(e: MapMouseEvent & { features?: MapGeoJSONFeature[] }) {
      const feature = e.features?.[0]
      if (!feature || feature.geometry.type !== 'Point') return

      const coords = feature.geometry.coordinates as [number, number]
      const amenityType = feature.properties?.amenityType as AmenityType
      const name: string | null = feature.properties?.name ?? null
      const groupAmenityId: string = feature.properties?.id ?? ''
      const hasWarning: boolean = feature.properties?.hasWarning === true
      const reporterEmail: string | null = feature.properties?.reporterEmail ?? null
      const reportedAt: string | null = feature.properties?.reportedAt ?? null

      if (popupRef.current) {
        popupRef.current.remove()
        popupRef.current = null
      }

      const popup = new Popup({ closeButton: true, closeOnClick: false })
        .setLngLat(coords)
        .setDOMContent(buildGroupAmenityPopupEl(name, amenityType, coords, groupAmenityId, hasWarning, reporterEmail, reportedAt))
        .addTo(map)

      popup.on('close', () => { popupRef.current = null })
      popupRef.current = popup
    }

    map.on('load', () => {
      // Route polyline layer — rendered beneath amenity circles
      map.addSource('route', {
        type: 'geojson',
        data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] }, properties: {} },
      })
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#3b82f6',
          'line-width': 5,
          'line-opacity': 0.85,
        },
      })

      // OSM Amenity source + layers
      map.addSource('amenities', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })

      for (const { id, amenityType, color } of OSM_AMENITY_LAYERS) {
        map.addLayer({
          id,
          type: 'circle',
          source: 'amenities',
          filter: ['==', ['get', 'amenityType'], amenityType],
          paint: {
            'circle-radius': 10,
            'circle-color': color,
            'circle-stroke-color': ['case', ['==', ['get', 'hasWarning'], true], '#dc2626', '#ffffff'],
            'circle-stroke-width': ['case', ['==', ['get', 'hasWarning'], true], 4, 2],
            'circle-opacity': 0.9,
          },
        })
        map.on('click', id, handleAmenityClick)
        map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer' })
        map.on('mouseleave', id, () => { map.getCanvas().style.cursor = '' })
      }

      // Warning text symbol layer for OSM amenities
      map.addLayer({
        id: 'amenities-warning-text',
        type: 'symbol',
        source: 'amenities',
        layout: {
          'text-field': ['case', ['==', ['get', 'hasWarning'], true], '⚠', ''],
          'text-size': 12,
          'text-anchor': 'bottom-left',
          'text-offset': [0.7, 0.2],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': '#dc2626',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      })

      // Group Amenity source + layers — larger radius, black stroke, distinct colors
      map.addSource('group-amenities', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })

      for (const { id, amenityType, color } of GROUP_AMENITY_LAYERS) {
        map.addLayer({
          id,
          type: 'circle',
          source: 'group-amenities',
          filter: ['==', ['get', 'amenityType'], amenityType],
          paint: {
            'circle-radius': 12,
            'circle-color': color,
            'circle-stroke-color': ['case', ['==', ['get', 'hasWarning'], true], '#dc2626', '#000000'],
            'circle-stroke-width': ['case', ['==', ['get', 'hasWarning'], true], 5, 3],
            'circle-opacity': 0.95,
          },
        })
        map.on('click', id, handleGroupAmenityClick)
        map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer' })
        map.on('mouseleave', id, () => { map.getCanvas().style.cursor = '' })
      }

      // Warning text symbol layer for Group amenities
      map.addLayer({
        id: 'group-amenities-warning-text',
        type: 'symbol',
        source: 'group-amenities',
        layout: {
          'text-field': ['case', ['==', ['get', 'hasWarning'], true], '⚠', ''],
          'text-size': 12,
          'text-anchor': 'bottom-left',
          'text-offset': [0.9, 0.3],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': '#dc2626',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      })

      // Request user's location on first load; moveend will trigger amenity re-fetch after fly
      if (navigator.geolocation) {
        setIsLocating(true)
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            map.flyTo({ center: [coords.longitude, coords.latitude], zoom: DEFAULT_ZOOM })
            setIsLocating(false)
            setLocateError(null)
          },
          () => {
            setIsLocating(false)
            // Stay at default center — no error shown for initial silent prompt
          },
          { timeout: 10_000 }
        )
      }

      scheduleAmenityFetch()
      setIsMapLoaded(true)
    })

    map.on('moveend', scheduleAmenityFetch)

    // Map click: place route point unless form is open or clicking an amenity icon
    map.on('click', (e) => {
      if (showAddAmenityFormRef.current) return

      const amenityHit = map.queryRenderedFeatures(e.point, {
        layers: [...AMENITY_LAYER_IDS, ...GROUP_AMENITY_LAYER_IDS],
      })
      if (amenityHit.length > 0) return

      const { lng, lat } = e.lngLat
      placePointRef.current({ lat, lng, label: `${lat.toFixed(5)}, ${lng.toFixed(5)}` })
    })

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer)
      popupRef.current?.remove()
      popupRef.current = null
      map.remove()
      mapRef.current = null
    }
  }, [])

  // ── Route marker sync ─────────────────────────────────────────────────────

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (routeStart) {
      if (startMarkerRef.current) {
        startMarkerRef.current.setLngLat([routeStart.lng, routeStart.lat])
      } else {
        startMarkerRef.current = new Marker({ element: createRouteMarkerEl('start') })
          .setLngLat([routeStart.lng, routeStart.lat])
          .addTo(map)
      }
    } else {
      startMarkerRef.current?.remove()
      startMarkerRef.current = null
    }
  }, [routeStart])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (routeEnd) {
      if (endMarkerRef.current) {
        endMarkerRef.current.setLngLat([routeEnd.lng, routeEnd.lat])
      } else {
        endMarkerRef.current = new Marker({ element: createRouteMarkerEl('end') })
          .setLngLat([routeEnd.lng, routeEnd.lat])
          .addTo(map)
      }
    } else {
      endMarkerRef.current?.remove()
      endMarkerRef.current = null
    }
  }, [routeEnd])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    for (const m of waypointMarkersRef.current) m.remove()
    waypointMarkersRef.current = []
    for (let i = 0; i < routeWaypoints.length; i++) {
      const wp = routeWaypoints[i]
      const marker = new Marker({ element: createRouteMarkerEl('waypoint', i) })
        .setLngLat([wp.lng, wp.lat])
        .addTo(map)
      waypointMarkersRef.current.push(marker)
    }
  }, [routeWaypoints])

  // ── GraphHopper routing ───────────────────────────────────────────────────

  useEffect(() => {
    if (!routeStart || !routeEnd) {
      setRouteResult(null)
      setRouteError(null)
      setIsRouting(false)
      return
    }

    const requestId = ++routeRequestIdRef.current
    setIsRouting(true)
    setRouteError(null)
    setRouteResult(null)

    const points = [routeStart, ...routeWaypoints, routeEnd]

    fetchRoute(points)
      .then(result => {
        if (routeRequestIdRef.current !== requestId) return
        setRouteResult(result)
        setIsRouting(false)
      })
      .catch((err: unknown) => {
        if (routeRequestIdRef.current !== requestId) return
        setIsRouting(false)
        if (err && typeof err === 'object' && 'kind' in err) {
          setRouteError(err as RouteError)
        } else {
          setRouteError({ kind: 'other', message: 'Could not compute route. Please try again.' })
        }
      })
  }, [routeStart, routeEnd, routeWaypoints])

  // ── Route polyline sync ───────────────────────────────────────────────────

  useEffect(() => {
    const map = mapRef.current
    if (!map || !isMapLoaded) return
    const source = map.getSource('route') as GeoJSONSource | undefined
    if (!source) return

    source.setData({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: routeResult?.coordinates ?? [] },
      properties: {},
    })
  }, [routeResult, isMapLoaded])

  // ── Active Reports loading ────────────────────────────────────────────────

  useEffect(() => {
    async function load() {
      try {
        const reports = await fetchAllActiveReports()
        setActiveReports(reports)
      } catch (err) {
        console.error('Failed to load active reports:', err)
      }
    }
    load()
  }, [activeReportsRefreshTrigger])

  // ── OSM amenity source sync — rebuilds whenever amenities OR reports change ──

  useEffect(() => {
    const map = mapRef.current
    if (!map || !isMapLoaded) return
    const source = map.getSource('amenities') as GeoJSONSource | undefined
    if (!source) return

    source.setData({
      type: 'FeatureCollection',
      features: buildOSMAmenityFeatures(osmAmenities, activeReports),
    })
  }, [osmAmenities, activeReports, isMapLoaded])

  // ── Group Amenity loading ─────────────────────────────────────────────────

  useEffect(() => {
    async function load() {
      try {
        const amenities = await fetchGroupAmenities()
        setGroupAmenities(amenities)
      } catch (err) {
        console.error('Failed to load group amenities:', err)
      }
    }
    load()
  }, [groupAmenitiesRefreshTrigger])

  // ── Group Amenity map sync ────────────────────────────────────────────────

  useEffect(() => {
    const map = mapRef.current
    if (!map || !isMapLoaded) return
    const source = map.getSource('group-amenities') as GeoJSONSource | undefined
    if (!source) return

    source.setData({
      type: 'FeatureCollection',
      features: buildGroupAmenityFeatures(groupAmenities, activeReports),
    })
  }, [groupAmenities, activeReports, isMapLoaded])

  // ── Draggable pin for Add Amenity form ────────────────────────────────────

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (showAddAmenityForm) {
      const center = map.getCenter()
      setAddAmenityLat(center.lat)
      setAddAmenityLng(center.lng)

      const marker = new Marker({ draggable: true, color: '#f59e0b' })
        .setLngLat([center.lng, center.lat])
        .addTo(map)

      marker.on('drag', () => {
        const pos = marker.getLngLat()
        setAddAmenityLat(pos.lat)
        setAddAmenityLng(pos.lng)
      })

      addAmenityMarkerRef.current = marker
    } else {
      addAmenityMarkerRef.current?.remove()
      addAmenityMarkerRef.current = null
    }
  }, [showAddAmenityForm])

  // ── Handlers ──────────────────────────────────────────────────────────────

  function handleClear() {
    setRouteStart(null)
    setRouteEnd(null)
    setRouteWaypoints([])
    setPlacementMode('start')
    setRouteResult(null)
    setRouteError(null)
    setIsRouting(false)
    setAmenityDetourStack([])
    ++routeRequestIdRef.current
  }

  function handleRemoveWaypoint(index: number) {
    const removedWaypoint = routeWaypoints[index]
    setRouteWaypoints(routeWaypoints.filter((_, i) => i !== index))
    if (removedWaypoint?.source === 'amenity') {
      setAmenityDetourStack(prev => popDetourSnapshot(prev))
    }
  }

  async function handleSignOut() {
    if (import.meta.env.VITE_DEV_SKIP_AUTH === 'true') return
    await supabase.auth.signOut()
  }

  function handleOpenSaveDialog() {
    setSaveRouteName('')
    setSaveError(null)
    setShowSaveDialog(true)
  }

  function handleCancelSave() {
    setShowSaveDialog(false)
    setSaveRouteName('')
    setSaveError(null)
  }

  async function handleConfirmSave() {
    const name = saveRouteName.trim()
    if (!name || !routeStart || !routeEnd) return

    if (import.meta.env.VITE_DEV_SKIP_AUTH === 'true') {
      setSaveError(
        'Dev mode: saving routes requires a real sign-in. Visit https://bike-map.vercel.app or remove VITE_DEV_SKIP_AUTH=true from .env.'
      )
      return
    }

    setIsSaving(true)
    setSaveError(null)

    try {
      await saveRoute({
        name,
        creatorEmail: session.user.email!,
        startPoint: routeStart,
        endPoint: routeEnd,
        waypoints: routeWaypoints,
      })
      setShowSaveDialog(false)
      setSaveRouteName('')
      setSavedRoutesRefreshTrigger(prev => prev + 1)
    } catch (err: unknown) {
      console.error('Failed to save route:', err)
      const code = err && typeof err === 'object' && 'code' in err
        ? String((err as { code: unknown }).code)
        : ''
      const msg = err && typeof err === 'object' && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err)
      if (code === '42P01' || code === 'PGRST205') {
        setSaveError('Routes table not found — run the database migrations in the Supabase SQL Editor (see RUN.md Step 5).')
      } else if (code === '42501') {
        setSaveError('Permission denied — try signing out and back in.')
      } else {
        setSaveError(`Could not save route (${code || 'error'}): ${msg}. Try signing out and back in.`)
      }
    } finally {
      setIsSaving(false)
    }
  }

  function handleLoadRoute(savedRoute: SavedRoute) {
    ++routeRequestIdRef.current
    setAmenityDetourStack([])
    setRouteStart(savedRoute.start_point)
    setRouteEnd(savedRoute.end_point)
    setRouteWaypoints(savedRoute.waypoints)
    setPlacementMode('waypoint')
  }

  function handleOpenAddAmenityForm() {
    setAmenitySubmitError(null)
    setShowAddAmenityForm(true)
  }

  function handleCloseAddAmenityForm() {
    setShowAddAmenityForm(false)
    setAmenitySubmitError(null)
  }

  function handleAmenityFormGPS() {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude, longitude } = pos.coords
        setAddAmenityLat(latitude)
        setAddAmenityLng(longitude)
        addAmenityMarkerRef.current?.setLngLat([longitude, latitude])
        mapRef.current?.flyTo({ center: [longitude, latitude], zoom: 16 })
      },
      err => console.warn('Geolocation error:', err)
    )
  }

  function handleLocateMe() {
    if (!navigator.geolocation || !mapRef.current) return
    setIsLocating(true)
    setLocateError(null)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        mapRef.current?.flyTo({ center: [coords.longitude, coords.latitude], zoom: DEFAULT_ZOOM })
        setIsLocating(false)
      },
      () => {
        setIsLocating(false)
        setLocateError('Location access denied. Enable it in your browser settings.')
      },
      { timeout: 10_000 }
    )
  }

  async function handleSubmitGroupAmenity(type: AmenityType, name: string, photo: File | null) {
    setIsSubmittingAmenity(true)
    setAmenitySubmitError(null)

    try {
      await submitGroupAmenity({
        type,
        name,
        lat: addAmenityLat,
        lng: addAmenityLng,
        photo,
        creatorEmail: session.user.email!,
      })
      setShowAddAmenityForm(false)
      setGroupAmenitiesRefreshTrigger(prev => prev + 1)
    } catch (err: unknown) {
      console.error('Failed to add group amenity:', err)
      const code = err && typeof err === 'object' && 'code' in err
        ? String((err as { code: unknown }).code)
        : ''
      if (code === '42P01') {
        setAmenitySubmitError('Database not set up — run Migrations in Supabase SQL Editor (see RUN.md).')
      } else if (code === '42501') {
        setAmenitySubmitError('Permission denied — try signing out and back in.')
      } else {
        setAmenitySubmitError('Could not save amenity. Check the browser console for details.')
      }
    } finally {
      setIsSubmittingAmenity(false)
    }
  }

  async function handleSubmitReport() {
    if (!reportTarget) return

    const note = reportNote.trim()
    if (note.length > 200) return

    setIsSubmittingReport(true)
    setReportSubmitError(null)

    try {
      await submitReport({
        amenityType: reportTarget.amenityType,
        osmId: reportTarget.osmId,
        groupAmenityId: reportTarget.groupAmenityId,
        reporterEmail: session.user.email!,
        note: note || null,
      })
      setShowReportForm(false)
      setReportTarget(null)
      setReportNote('')
      setActiveReportsRefreshTrigger(prev => prev + 1)
    } catch (err: unknown) {
      console.error('Failed to submit report:', err)
      const code = err && typeof err === 'object' && 'code' in err
        ? String((err as { code: unknown }).code)
        : ''
      if (code === '42501') {
        setReportSubmitError('Permission denied — try signing out and back in.')
      } else {
        setReportSubmitError('Could not submit report. Check the browser console for details.')
      }
    } finally {
      setIsSubmittingReport(false)
    }
  }

  function handleCancelReport() {
    setShowReportForm(false)
    setReportTarget(null)
    setReportNote('')
    setReportSubmitError(null)
  }

  const isDevMode = import.meta.env.VITE_DEV_SKIP_AUTH === 'true'

  return (
    <div className="map-view">
      <header className="map-header">
        <span className="map-header-email">
          {session.user.email}
          {isDevMode && <span className="dev-badge"> [DEV]</span>}
        </span>
        <div className="map-header-actions">
          {/* Locate me — centers the map on the user's current position */}
          <button
            className={`map-header-btn${isLocating ? ' map-header-btn--loading' : ''}`}
            onClick={handleLocateMe}
            disabled={isLocating}
            title="Center map on my location"
            data-testid="locate-me-btn"
          >
            {isLocating ? '…' : 'Locate'}
          </button>

          {/* Add Group Amenity */}
          {!showAddAmenityForm && (
            <button
              className="map-header-btn map-header-btn--amenity"
              onClick={handleOpenAddAmenityForm}
              title="Add a new amenity to the map"
              data-testid="add-amenity-fab"
            >
              + Amenity
            </button>
          )}

          {isAdmin && onManageInvites && (
            <button onClick={onManageInvites} data-testid="manage-invites-btn">
              Manage Invites
            </button>
          )}
          <button
            onClick={handleSignOut}
            disabled={isDevMode}
            title={isDevMode ? 'Sign-out disabled in dev mode' : undefined}
          >
            Sign out
          </button>
        </div>
      </header>

      <div className="map-area">
        <div ref={containerRef} className="map-container" />

        {osmFetchError && (
          <div className="osm-fetch-error" data-testid="osm-fetch-error">
            ⚠️ {osmFetchError}
            {' '}
            <button
              className="osm-fetch-error-retry"
              onClick={() => scheduleAmenityFetchRef.current?.()}
            >
              Retry
            </button>
          </div>
        )}

        {isLoadingAmenities && !osmFetchError && (
          <div className="amenity-loading-badge" data-testid="amenity-loading-badge">
            Loading amenities…
          </div>
        )}

        {locateError && (
          <div className="locate-error-badge" data-testid="locate-error-badge">
            {locateError}
          </div>
        )}

        <RoutePlanPanel
          placementMode={placementMode}
          routeStart={routeStart}
          routeEnd={routeEnd}
          routeWaypoints={routeWaypoints}
          onSetMode={setPlacementMode}
          onPlacePoint={(p) => placePointRef.current(p)}
          onClear={handleClear}
          isRouting={isRouting}
          routeResult={routeResult}
          routeError={routeError}
          onRemoveWaypoint={handleRemoveWaypoint}
          amenityDetourBase={amenityDetourBase}
          onSaveRoute={handleOpenSaveDialog}
        />

        <SavedRoutesPanel
          onLoadRoute={handleLoadRoute}
          refreshTrigger={savedRoutesRefreshTrigger}
        />

        {showAddAmenityForm && (
          <AddGroupAmenityForm
            lat={addAmenityLat}
            lng={addAmenityLng}
            isSubmitting={isSubmittingAmenity}
            submitError={amenitySubmitError}
            onUseGPS={handleAmenityFormGPS}
            onClose={handleCloseAddAmenityForm}
            onSubmit={handleSubmitGroupAmenity}
          />
        )}

        {/* Report Broken dialog */}
        {showReportForm && reportTarget && (
          <div
            className="report-dialog-overlay"
            data-testid="report-dialog-overlay"
            onClick={(e) => { if (e.target === e.currentTarget) handleCancelReport() }}
          >
            <div className="report-dialog" data-testid="report-dialog">
              <h3 className="report-dialog-title">Report broken</h3>
              <p className="report-dialog-amenity">
                {reportTarget.name ?? TYPE_LABELS[reportTarget.type]}
              </p>
              <label className="report-dialog-label" htmlFor="report-note">
                Note <span className="optional-label">(optional, max 200 chars)</span>
              </label>
              <textarea
                id="report-note"
                className="report-dialog-textarea"
                placeholder="Describe the issue…"
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                maxLength={200}
                rows={3}
                data-testid="report-note-input"
              />
              {reportNote.length > 200 && (
                <p className="report-dialog-char-error" role="alert">
                  Note must be 200 characters or fewer.
                </p>
              )}
              {reportSubmitError && (
                <p className="report-dialog-error" role="alert" data-testid="report-submit-error">
                  {reportSubmitError}
                </p>
              )}
              <div className="report-dialog-actions">
                <button
                  className="report-dialog-cancel"
                  onClick={handleCancelReport}
                  disabled={isSubmittingReport}
                  data-testid="report-dialog-cancel"
                >
                  Cancel
                </button>
                <button
                  className="report-dialog-submit"
                  onClick={handleSubmitReport}
                  disabled={isSubmittingReport || reportNote.length > 200}
                  data-testid="report-dialog-submit"
                >
                  {isSubmittingReport ? 'Submitting…' : 'Submit report'}
                </button>
              </div>
            </div>
          </div>
        )}

        {showSaveDialog && (
          <div
            className="save-dialog-overlay"
            data-testid="save-dialog-overlay"
            onClick={(e) => { if (e.target === e.currentTarget) handleCancelSave() }}
          >
            <div className="save-dialog" data-testid="save-dialog">
              <h3 className="save-dialog-title">Save Route</h3>
              <label className="save-dialog-label" htmlFor="save-route-name">
                Route name
              </label>
              <input
                id="save-route-name"
                className="save-dialog-input"
                type="text"
                placeholder="e.g. Morning Loop"
                value={saveRouteName}
                onChange={(e) => setSaveRouteName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmSave()
                  if (e.key === 'Escape') handleCancelSave()
                }}
                autoFocus
                maxLength={100}
                data-testid="save-route-name-input"
              />
              {saveError && (
                <p className="save-dialog-error" role="alert" data-testid="save-dialog-error">
                  {saveError}
                </p>
              )}
              <div className="save-dialog-actions">
                <button
                  className="save-dialog-cancel"
                  onClick={handleCancelSave}
                  disabled={isSaving}
                  data-testid="save-dialog-cancel"
                >
                  Cancel
                </button>
                <button
                  className="save-dialog-confirm"
                  onClick={handleConfirmSave}
                  disabled={isSaving || saveRouteName.trim().length === 0}
                  data-testid="save-dialog-confirm"
                >
                  {isSaving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default MapView
