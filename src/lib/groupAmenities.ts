import { supabase } from './supabase'
import type { AmenityType } from './overpass'

export interface GroupAmenity {
  id: string
  type: AmenityType
  name: string | null
  lat: number
  lng: number
  photo_url: string | null
  creator_email: string
  created_at: string
}

const PHOTO_MAX_BYTES = 2 * 1024 * 1024

// ── Dev-mode in-memory mock ───────────────────────────────────────────────────
// Active in the browser when VITE_DEV_SKIP_AUTH=true.
// Disabled in Vitest so mocked-supabase tests run normally.

const IS_DEV_BROWSER_MODE =
  !import.meta.env.VITEST &&
  import.meta.env.VITE_DEV_SKIP_AUTH === 'true'

// Two Group Amenities near the default Chicago center for reviewer testing.
const DEV_MOCK_GROUP_AMENITIES: GroupAmenity[] = [
  {
    id: 'dev-group-1',
    type: 'bathroom',
    name: 'Dev Bathroom (mock)',
    lat: 41.8790,
    lng: -87.6295,
    photo_url: null,
    creator_email: 'dev@example.com',
    created_at: '2026-05-01T10:00:00Z',
  },
  {
    id: 'dev-group-2',
    type: 'water',
    name: 'Dev Water Station (mock)',
    lat: 41.8775,
    lng: -87.6310,
    photo_url: null,
    creator_email: 'dev@example.com',
    created_at: '2026-05-01T11:00:00Z',
  },
]

// ── resizePhotoIfNeeded ───────────────────────────────────────────────────────

export async function resizePhotoIfNeeded(file: File): Promise<Blob> {
  if (file.size <= PHOTO_MAX_BYTES) return file

  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)

    img.onload = () => {
      URL.revokeObjectURL(url)
      attempt(img, 1.0)
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not load image for resizing'))
    }

    img.src = url

    function attempt(source: HTMLImageElement, scale: number) {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(source.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(source.naturalHeight * scale))

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Canvas 2D context unavailable'))
        return
      }

      ctx.drawImage(source, 0, 0, canvas.width, canvas.height)

      canvas.toBlob(
        blob => {
          if (!blob) {
            reject(new Error('Canvas toBlob produced null'))
            return
          }
          if (blob.size <= PHOTO_MAX_BYTES || scale <= 0.15) {
            resolve(blob)
          } else {
            attempt(source, scale * 0.75)
          }
        },
        'image/jpeg',
        0.85
      )
    }
  })
}

// ── fetchGroupAmenities ───────────────────────────────────────────────────────

export async function fetchGroupAmenities(): Promise<GroupAmenity[]> {
  if (IS_DEV_BROWSER_MODE) return DEV_MOCK_GROUP_AMENITIES

  const { data, error } = await supabase.rpc('get_group_amenities')
  if (error) throw error
  return (data ?? []) as GroupAmenity[]
}

// ── submitGroupAmenity ────────────────────────────────────────────────────────

export interface SubmitGroupAmenityParams {
  type: AmenityType
  name: string
  lat: number
  lng: number
  photo: File | null
  creatorEmail: string
}

export async function submitGroupAmenity(params: SubmitGroupAmenityParams): Promise<void> {
  if (IS_DEV_BROWSER_MODE) {
    // In dev mode submission is a no-op; mock amenities are pre-loaded.
    return
  }

  const { type, name, lat, lng, photo, creatorEmail } = params

  let photoUrl: string | null = null

  if (photo) {
    const resized = await resizePhotoIfNeeded(photo)
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from('amenity-photos')
      .upload(filename, resized, { contentType: 'image/jpeg', upsert: false })
    if (uploadError) throw uploadError
    const { data: urlData } = supabase.storage
      .from('amenity-photos')
      .getPublicUrl(uploadData.path)
    photoUrl = urlData.publicUrl
  }

  const { error } = await supabase.from('group_amenities').insert({
    type,
    name: name.trim() || null,
    // PostgREST accepts EWKT for geography columns
    coordinates: `SRID=4326;POINT(${lng} ${lat})`,
    photo_url: photoUrl,
    creator_email: creatorEmail,
  })

  if (error) throw error
}
