import { useEffect, useState } from 'react'
import { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { checkInvite } from './lib/invites'
import type { InviteRole } from './lib/invites'
import SignInPage from './components/SignInPage'
import MapView from './components/MapView'
import InviteManagementScreen from './components/InviteManagementScreen'

const DEV_SKIP_AUTH = import.meta.env.VITE_DEV_SKIP_AUTH === 'true'

// Minimal synthetic session used only when VITE_DEV_SKIP_AUTH=true.
const DEV_SESSION = {
  user: { email: 'dev@localhost', id: 'dev-user' },
} as Session

function App() {
  const [session, setSession] = useState<Session | null | undefined>(
    DEV_SKIP_AUTH ? DEV_SESSION : undefined
  )
  const [userRole, setUserRole] = useState<InviteRole>('member')
  const [roleLoaded, setRoleLoaded] = useState(DEV_SKIP_AUTH)
  const [showAdminScreen, setShowAdminScreen] = useState(false)

  useEffect(() => {
    if (DEV_SKIP_AUTH) return

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (!session) {
        setShowAdminScreen(false)
        setRoleLoaded(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (DEV_SKIP_AUTH) {
      setUserRole('admin')
      setRoleLoaded(true)
      return
    }

    if (!session?.user?.email) {
      setUserRole('member')
      setRoleLoaded(true)
      return
    }

    setRoleLoaded(false)
    checkInvite(session.user.email)
      .then(invite => {
        // Default to 'member' if email isn't in the invites table.
        setUserRole(invite?.role ?? 'member')
        setRoleLoaded(true)
      })
      .catch(() => {
        // Invites table may not exist or is unreachable — treat as member.
        setUserRole('member')
        setRoleLoaded(true)
      })
  }, [session])

  // Still resolving the initial session from storage
  if (session === undefined) return null

  if (session === null) return <SignInPage />

  // Checking invite status (admin role lookup)
  if (!roleLoaded) return null

  if (showAdminScreen) {
    return (
      <InviteManagementScreen
        session={session}
        onBack={() => setShowAdminScreen(false)}
      />
    )
  }

  return (
    <MapView
      session={session}
      isAdmin={userRole === 'admin'}
      onManageInvites={() => setShowAdminScreen(true)}
    />
  )
}

export default App
