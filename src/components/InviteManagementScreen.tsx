import { useState, useEffect, FormEvent } from 'react'
import { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { listAllInvites, addInvite, removeInvite } from '../lib/invites'
import type { Invite, InviteRole } from '../lib/invites'

interface InviteManagementScreenProps {
  session: Session
  onBack: () => void
}

function InviteManagementScreen({ session, onBack }: InviteManagementScreenProps) {
  const [invites, setInvites] = useState<Invite[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [newEmail, setNewEmail] = useState('')
  const [newRole, setNewRole] = useState<InviteRole>('member')
  const [isAdding, setIsAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  const [removingEmail, setRemovingEmail] = useState<string | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)

  const currentEmail = session.user.email!

  useEffect(() => {
    loadInvites()
  }, [])

  async function loadInvites() {
    setIsLoading(true)
    setLoadError(null)
    try {
      const data = await listAllInvites()
      setInvites(data)
    } catch {
      setLoadError('Failed to load invites. Check the browser console for details.')
    } finally {
      setIsLoading(false)
    }
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault()
    const email = newEmail.trim().toLowerCase()
    if (!email) return

    setIsAdding(true)
    setAddError(null)
    try {
      await addInvite(email, newRole)
      setNewEmail('')
      setNewRole('member')
      await loadInvites()
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : ''
      if (code === '23505') {
        setAddError(`${email} is already on the invite list.`)
      } else if (code === '42501') {
        setAddError('Permission denied — only Admins can add Invites.')
      } else {
        setAddError('Could not add Invite. Check the browser console for details.')
      }
    } finally {
      setIsAdding(false)
    }
  }

  async function handleRemove(email: string) {
    setRemovingEmail(email)
    setRemoveError(null)
    try {
      await removeInvite(email)
      setInvites(prev => prev.filter(i => i.email !== email))
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : ''
      if (code === '42501') {
        setRemoveError('Permission denied — only Admins can remove Invites.')
      } else {
        setRemoveError('Could not remove Invite. Check the browser console for details.')
      }
    } finally {
      setRemovingEmail(null)
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut()
  }

  return (
    <div className="admin-screen">
      <header className="map-header">
        <div className="map-header-actions">
          <button onClick={onBack} data-testid="admin-back-btn">
            ← Map
          </button>
          <span style={{ fontWeight: 700 }}>Manage Invites</span>
        </div>
        <div className="map-header-actions">
          <span className="map-header-email">{currentEmail}</span>
          <button onClick={handleSignOut}>Sign out</button>
        </div>
      </header>

      <main className="admin-main">
        <section className="admin-section">
          <h2 className="admin-section-title">Add Invite</h2>
          <form
            className="admin-add-form"
            onSubmit={handleAdd}
            data-testid="admin-add-form"
          >
            <input
              type="email"
              className="admin-add-email-input"
              placeholder="email@example.com"
              value={newEmail}
              onChange={e => setNewEmail(e.target.value)}
              required
              disabled={isAdding}
              data-testid="admin-add-email-input"
            />
            <select
              className="admin-add-role-select"
              value={newRole}
              onChange={e => setNewRole(e.target.value as InviteRole)}
              disabled={isAdding}
              data-testid="admin-add-role-select"
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
            <button
              type="submit"
              className="admin-add-submit-btn"
              disabled={isAdding || newEmail.trim().length === 0}
              data-testid="admin-add-submit-btn"
            >
              {isAdding ? 'Adding…' : 'Add'}
            </button>
          </form>
          {addError && (
            <p className="admin-error" role="alert" data-testid="admin-add-error">
              {addError}
            </p>
          )}
        </section>

        <section className="admin-section">
          <h2 className="admin-section-title">Current Invites</h2>
          {isLoading && (
            <p className="admin-loading" data-testid="admin-invites-loading">
              Loading…
            </p>
          )}
          {loadError && (
            <p className="admin-error" role="alert" data-testid="admin-load-error">
              {loadError}
            </p>
          )}
          {!isLoading && !loadError && (
            <ul className="admin-invites-list" data-testid="admin-invites-list">
              {invites.map(invite => (
                <li
                  key={invite.email}
                  className="admin-invite-item"
                  data-testid="admin-invite-item"
                >
                  <div className="admin-invite-info">
                    <span className="admin-invite-email">{invite.email}</span>
                    <span className={`admin-invite-role admin-invite-role-${invite.role}`}>
                      {invite.role}
                    </span>
                  </div>
                  <button
                    className="admin-remove-btn"
                    onClick={() => handleRemove(invite.email)}
                    disabled={
                      removingEmail === invite.email || invite.email === currentEmail
                    }
                    title={
                      invite.email === currentEmail
                        ? 'Cannot remove your own Invite'
                        : undefined
                    }
                    data-testid={`admin-remove-btn-${invite.email}`}
                  >
                    {removingEmail === invite.email ? 'Removing…' : 'Remove'}
                  </button>
                </li>
              ))}
              {invites.length === 0 && (
                <li className="admin-invites-empty">No invites found.</li>
              )}
            </ul>
          )}
          {removeError && (
            <p className="admin-error" role="alert" data-testid="admin-remove-error">
              {removeError}
            </p>
          )}
        </section>
      </main>
    </div>
  )
}

export default InviteManagementScreen
