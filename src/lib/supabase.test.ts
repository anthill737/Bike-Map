import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

describe('supabase env-var validation', () => {
  beforeEach(() => {
    vi.resetModules()
    // Disable the dev bypass so the credential validation code runs
    vi.stubEnv('VITE_DEV_SKIP_AUTH', '')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('throws when VITE_SUPABASE_URL is missing', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'valid-anon-key')
    await expect(import('./supabase')).rejects.toThrow('VITE_SUPABASE_URL is not set')
  })

  it('throws when VITE_SUPABASE_ANON_KEY is missing', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
    await expect(import('./supabase')).rejects.toThrow('VITE_SUPABASE_ANON_KEY is not set')
  })
})
