import { useState, FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { checkInviteRpc } from '../lib/invites'

type Status = 'idle' | 'loading' | 'sent' | 'error'

function isFetchError(message: string): boolean {
  const lower = message.toLowerCase()
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('fetch error') ||
    lower.includes('load failed')
  )
}

function SignInPage() {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [errorMessage, setErrorMessage] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setStatus('loading')
    setErrorMessage('')

    try {
      const invited = await checkInviteRpc(email)
      if (!invited) {
        setStatus('error')
        setErrorMessage('This email is not on the invite list.')
        return
      }

      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: window.location.origin },
      })

      if (error) {
        setStatus('error')
        setErrorMessage(
          isFetchError(error.message || '')
            ? 'Cannot reach the sign-in service. Verify your VITE_SUPABASE_URL is correct and that Email auth is enabled in your Supabase project (Authentication → Providers → Email). See RUN.md for setup details.'
            : error.message || 'Unable to send sign-in link. Please try again.'
        )
      } else {
        setStatus('sent')
      }
    } catch (err) {
      setStatus('error')
      const message = err instanceof Error ? err.message : String(err)
      setErrorMessage(
        isFetchError(message)
          ? 'Cannot reach the sign-in service. Check your Supabase credentials in .env and see RUN.md for setup help.'
          : 'An unexpected error occurred. Please try again.'
      )
    }
  }

  return (
    <div className="sign-in">
      <h1>Bike Map</h1>
      {status === 'sent' ? (
        <p>Check your email for a sign-in link.</p>
      ) : (
        <form onSubmit={handleSubmit}>
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            disabled={status === 'loading'}
            placeholder="you@example.com"
          />
          <button type="submit" disabled={status === 'loading'}>
            {status === 'loading' ? 'Sending…' : 'Send sign-in link'}
          </button>
          {status === 'error' && (
            <p role="alert" className="error">
              {errorMessage}
            </p>
          )}
        </form>
      )}
    </div>
  )
}

export default SignInPage
