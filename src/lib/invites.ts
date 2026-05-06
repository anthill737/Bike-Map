import { supabase } from './supabase'

export type InviteRole = 'admin' | 'member'

export interface Invite {
  email: string
  role: InviteRole
}

const DEV_SKIP_AUTH = import.meta.env.VITE_DEV_SKIP_AUTH === 'true'

// In-memory invite store used only when VITE_DEV_SKIP_AUTH=true.
// Provides a working demo without a real Supabase connection.
let devInvites: Invite[] = [
  { email: 'dev@localhost', role: 'admin' },
  { email: 'rider@example.com', role: 'member' },
]

/**
 * Looks up the invite row for a signed-in Group Member.
 * Returns null if the email is not on the invite list or the query fails.
 * Requires an authenticated session (RLS allows only own-row reads).
 */
export async function checkInvite(email: string): Promise<Invite | null> {
  const { data, error } = await supabase
    .from('invites')
    .select('email, role')
    .eq('email', email)
    .single()

  if (error || !data) return null
  return data as Invite
}

export async function isInvited(email: string): Promise<boolean> {
  return (await checkInvite(email)) !== null
}

/**
 * Calls the check_invite_status RPC, which runs SECURITY DEFINER and is
 * accessible to the anon role.  Safe to call before sign-in.
 *
 * Returns true if the email is on the invite list.
 * Falls back to true on RPC failure so the OTP attempt can still proceed
 * and the server-side trigger remains the authoritative gate.
 */
export async function checkInviteRpc(email: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('check_invite_status', {
    p_email: email,
  })
  if (error) {
    console.error('check_invite_status RPC error:', error)
    return true
  }
  return data === true
}

/** Returns all Invite rows, ordered by email. Requires admin role (RLS). */
export async function listAllInvites(): Promise<Invite[]> {
  if (DEV_SKIP_AUTH) {
    return [...devInvites].sort((a, b) => a.email.localeCompare(b.email))
  }
  const { data, error } = await supabase
    .from('invites')
    .select('email, role')
    .order('email')
  if (error) throw error
  return (data ?? []) as Invite[]
}

/** Inserts a new Invite row. Requires admin role (RLS). */
export async function addInvite(email: string, role: InviteRole): Promise<void> {
  if (DEV_SKIP_AUTH) {
    if (devInvites.some(i => i.email === email)) {
      throw { code: '23505', message: 'duplicate key value violates unique constraint' }
    }
    devInvites.push({ email, role })
    return
  }
  const { error } = await supabase
    .from('invites')
    .insert({ email, role })
  if (error) throw error
}

/** Deletes an Invite row by email. Requires admin role (RLS). */
export async function removeInvite(email: string): Promise<void> {
  if (DEV_SKIP_AUTH) {
    devInvites = devInvites.filter(i => i.email !== email)
    return
  }
  const { error } = await supabase
    .from('invites')
    .delete()
    .eq('email', email)
  if (error) throw error
}
