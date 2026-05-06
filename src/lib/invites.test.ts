import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./supabase', () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
}))

import { supabase } from './supabase'
import {
  checkInvite,
  isInvited,
  checkInviteRpc,
  listAllInvites,
  addInvite,
  removeInvite,
} from './invites'

function mockQuery(result: { data: unknown; error: unknown }) {
  vi.mocked(supabase.from).mockReturnValue({
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue(result),
      }),
    }),
  } as unknown as ReturnType<typeof supabase.from>)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('checkInvite', () => {
  it('returns the invite row for an invited email', async () => {
    const invite = { email: 'anthonyhill737@gmail.com', role: 'admin' }
    mockQuery({ data: invite, error: null })

    const result = await checkInvite('anthonyhill737@gmail.com')

    expect(result).toEqual(invite)
    expect(supabase.from).toHaveBeenCalledWith('invites')
  })

  it('returns null when the email is not in the invite list', async () => {
    mockQuery({ data: null, error: { code: 'PGRST116', message: 'Row not found' } })

    const result = await checkInvite('stranger@example.com')

    expect(result).toBeNull()
  })

  it('returns null when supabase returns a network or DB error', async () => {
    mockQuery({ data: null, error: { message: 'connection refused' } })

    const result = await checkInvite('anyone@example.com')

    expect(result).toBeNull()
  })
})

describe('isInvited', () => {
  it('returns true when the email has an invite row', async () => {
    mockQuery({ data: { email: 'anthonyhill737@gmail.com', role: 'admin' }, error: null })

    expect(await isInvited('anthonyhill737@gmail.com')).toBe(true)
  })

  it('returns false when the email is not invited', async () => {
    mockQuery({ data: null, error: { code: 'PGRST116' } })

    expect(await isInvited('nobody@example.com')).toBe(false)
  })
})

describe('checkInviteRpc', () => {
  it('returns true when the RPC says the email is invited', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: true, error: null } as never)

    expect(await checkInviteRpc('anthonyhill737@gmail.com')).toBe(true)
    expect(supabase.rpc).toHaveBeenCalledWith('check_invite_status', {
      p_email: 'anthonyhill737@gmail.com',
    })
  })

  it('returns false when the RPC says the email is not invited', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: false, error: null } as never)

    expect(await checkInviteRpc('stranger@example.com')).toBe(false)
  })

  it('falls back to true when the RPC errors (so the OTP attempt can proceed)', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: null,
      error: { message: 'function not found' },
    } as never)

    expect(await checkInviteRpc('anyone@example.com')).toBe(true)
  })
})

describe('listAllInvites', () => {
  it('returns all invite rows ordered by email', async () => {
    const invites = [
      { email: 'a@example.com', role: 'admin' },
      { email: 'b@example.com', role: 'member' },
    ]
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockResolvedValue({ data: invites, error: null }),
      }),
    } as unknown as ReturnType<typeof supabase.from>)

    const result = await listAllInvites()

    expect(result).toEqual(invites)
    expect(supabase.from).toHaveBeenCalledWith('invites')
  })

  it('returns empty array when table is empty', async () => {
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockResolvedValue({ data: [], error: null }),
      }),
    } as unknown as ReturnType<typeof supabase.from>)

    const result = await listAllInvites()

    expect(result).toEqual([])
  })

  it('throws when Supabase returns an error', async () => {
    const dbError = { message: 'permission denied', code: '42501' }
    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockResolvedValue({ data: null, error: dbError }),
      }),
    } as unknown as ReturnType<typeof supabase.from>)

    await expect(listAllInvites()).rejects.toEqual(dbError)
  })
})

describe('addInvite', () => {
  it('resolves without value when insert succeeds', async () => {
    vi.mocked(supabase.from).mockReturnValue({
      insert: vi.fn().mockResolvedValue({ data: null, error: null }),
    } as unknown as ReturnType<typeof supabase.from>)

    await expect(addInvite('new@example.com', 'member')).resolves.toBeUndefined()
    expect(supabase.from).toHaveBeenCalledWith('invites')
  })

  it('throws when Supabase returns an error (e.g. duplicate email)', async () => {
    const dbError = { message: 'duplicate key', code: '23505' }
    vi.mocked(supabase.from).mockReturnValue({
      insert: vi.fn().mockResolvedValue({ data: null, error: dbError }),
    } as unknown as ReturnType<typeof supabase.from>)

    await expect(addInvite('existing@example.com', 'member')).rejects.toEqual(dbError)
  })

  it('throws when Supabase returns a permission error (non-admin)', async () => {
    const dbError = { message: 'new row violates row-level security policy', code: '42501' }
    vi.mocked(supabase.from).mockReturnValue({
      insert: vi.fn().mockResolvedValue({ data: null, error: dbError }),
    } as unknown as ReturnType<typeof supabase.from>)

    await expect(addInvite('blocked@example.com', 'member')).rejects.toEqual(dbError)
  })
})

describe('removeInvite', () => {
  it('resolves without value when delete succeeds', async () => {
    vi.mocked(supabase.from).mockReturnValue({
      delete: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: null, error: null }),
      }),
    } as unknown as ReturnType<typeof supabase.from>)

    await expect(removeInvite('old@example.com')).resolves.toBeUndefined()
    expect(supabase.from).toHaveBeenCalledWith('invites')
  })

  it('throws when Supabase returns a permission error (non-admin)', async () => {
    const dbError = { message: 'permission denied', code: '42501' }
    vi.mocked(supabase.from).mockReturnValue({
      delete: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: null, error: dbError }),
      }),
    } as unknown as ReturnType<typeof supabase.from>)

    await expect(removeInvite('someone@example.com')).rejects.toEqual(dbError)
  })
})
