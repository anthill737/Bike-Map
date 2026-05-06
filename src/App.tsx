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
  const [userRole, setUserRole] = useState<InviteRole | null>(null)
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
      if (!session) setShowAdminScreen(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    // In dev mode there is no real Supabase connection, so treat the synthetic
    // dev session as admin so the invite management screen can be exercised.
    if (DEV_SKIP_AUTH) {
      setUserRole('admin')
      return
    }

    if (!session?.user?.email) {
      setUserRole(null)
      return
    }
    checkInvite(session.user.email).then(invite => {
      setUserRole(invite?.role ?? null)
    })
  }, [session])

  // Still resolving the initial session from storage
  if (session === undefined) return null

  if (session === null) return <SignInPage />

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
