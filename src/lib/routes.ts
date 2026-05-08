import { supabase } from './supabase'
import type { RoutePoint } from '../components/RoutePlanPanel'

export interface SavedRoute {
  id: string
  name: string
  creator_email: string
  created_at: string
  start_point: RoutePoint
  end_point: RoutePoint
  waypoints: RoutePoint[]
  group_id: string
}

export async function saveRoute(params: {
  name: string
  creatorEmail: string
  startPoint: RoutePoint
  endPoint: RoutePoint
  waypoints: RoutePoint[]
}): Promise<SavedRoute> {
  const { data, error } = await supabase
    .from('routes')
    .insert({
      name: params.name,
      creator_email: params.creatorEmail,
      start_point: params.startPoint,
      end_point: params.endPoint,
      waypoints: params.waypoints,
    })
    .select()
    .single()

  if (error) {
    console.error('[routes] saveRoute failed:', error)
    throw error
  }
  return data as SavedRoute
}

export async function listSavedRoutes(): Promise<SavedRoute[]> {
  const { data: sessionData } = await supabase.auth.getSession()
  const email = sessionData.session?.user?.email
  if (!email) return []

  const { data, error } = await supabase
    .from('routes')
    .select('*')
    .eq('creator_email', email)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[routes] listSavedRoutes failed:', error)
    throw error
  }
  return (data ?? []) as SavedRoute[]
}
