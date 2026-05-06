// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react'
import InviteManagementScreen from './InviteManagementScreen'
import type { Session } from '@supabase/supabase-js'

vi.mock('../lib/invites', () => ({
  listAllInvites: vi.fn(),
  addInvite: vi.fn(),
  removeInvite: vi.fn(),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { signOut: vi.fn().mockResolvedValue({}) },
  },
}))

import { listAllInvites, addInvite, removeInvite } from '../lib/invites'

const mockList = vi.mocked(listAllInvites)
const mockAdd = vi.mocked(addInvite)
const mockRemove = vi.mocked(removeInvite)

const ADMIN_SESSION = {
  user: { email: 'anthonyhill737@gmail.com', id: 'admin-id' },
} as Session

const SAMPLE_INVITES = [
  { email: 'anthonyhill737@gmail.com', role: 'admin' as const },
  { email: 'rider@example.com', role: 'member' as const },
]

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
})

describe('InviteManagementScreen', () => {
  describe('loading state', () => {
    it('shows loading indicator while fetching invites', async () => {
      let resolve!: (value: typeof SAMPLE_INVITES) => void
      mockList.mockReturnValue(new Promise(r => { resolve = r }))

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      expect(screen.getByTestId('admin-invites-loading')).toBeTruthy()

      await act(async () => { resolve(SAMPLE_INVITES) })
    })
  })

  describe('invite list', () => {
    it('renders all invites after loading', async () => {
      mockList.mockResolvedValue(SAMPLE_INVITES)

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.queryByTestId('admin-invites-loading')).toBeNull()
      )

      expect(screen.getByTestId('admin-invites-list')).toBeTruthy()
      const items = screen.getAllByTestId('admin-invite-item')
      expect(items).toHaveLength(2)
      // rider@example.com only appears in the invite list, not the header
      expect(screen.getByText('rider@example.com')).toBeTruthy()
      // admin email appears in both header and invite list
      expect(screen.getAllByText('anthonyhill737@gmail.com')).toHaveLength(2)
    })

    it('shows empty message when there are no invites', async () => {
      mockList.mockResolvedValue([])

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.queryByTestId('admin-invites-loading')).toBeNull()
      )

      expect(screen.getByText('No invites found.')).toBeTruthy()
    })

    it('shows load error when listAllInvites rejects', async () => {
      mockList.mockRejectedValue(new Error('network'))

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.queryByTestId('admin-invites-loading')).toBeNull()
      )

      expect(screen.getByTestId('admin-load-error')).toBeTruthy()
    })

    it('shows the role badge for each invite', async () => {
      mockList.mockResolvedValue(SAMPLE_INVITES)

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.queryByTestId('admin-invites-loading')).toBeNull()
      )

      expect(screen.getByText('admin')).toBeTruthy()
      expect(screen.getByText('member')).toBeTruthy()
    })
  })

  describe('add invite', () => {
    it('submit button is disabled while email input is empty', async () => {
      mockList.mockResolvedValue([])

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.queryByTestId('admin-invites-loading')).toBeNull()
      )

      const submitBtn = screen.getByTestId('admin-add-submit-btn') as HTMLButtonElement
      expect(submitBtn.disabled).toBe(true)
    })

    it('adds a new invite and refreshes the list on success', async () => {
      const extended = [
        ...SAMPLE_INVITES,
        { email: 'newrider@example.com', role: 'member' as const },
      ]
      mockList.mockResolvedValueOnce(SAMPLE_INVITES).mockResolvedValueOnce(extended)
      mockAdd.mockResolvedValue(undefined)

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.queryByTestId('admin-invites-loading')).toBeNull()
      )

      fireEvent.change(screen.getByTestId('admin-add-email-input'), {
        target: { value: 'newrider@example.com' },
      })
      fireEvent.change(screen.getByTestId('admin-add-role-select'), {
        target: { value: 'member' },
      })

      await act(async () => {
        fireEvent.submit(screen.getByTestId('admin-add-form'))
      })

      expect(mockAdd).toHaveBeenCalledWith('newrider@example.com', 'member')

      await waitFor(() =>
        expect(screen.getAllByTestId('admin-invite-item')).toHaveLength(3)
      )
    })

    it('shows duplicate error when code is 23505', async () => {
      mockList.mockResolvedValue(SAMPLE_INVITES)
      mockAdd.mockRejectedValue({ code: '23505' })

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.queryByTestId('admin-invites-loading')).toBeNull()
      )

      fireEvent.change(screen.getByTestId('admin-add-email-input'), {
        target: { value: 'rider@example.com' },
      })

      await act(async () => {
        fireEvent.submit(screen.getByTestId('admin-add-form'))
      })

      await waitFor(() =>
        expect(screen.getByTestId('admin-add-error')).toBeTruthy()
      )
      expect(screen.getByTestId('admin-add-error').textContent).toContain(
        'already on the invite list'
      )
    })

    it('shows permission error when code is 42501', async () => {
      mockList.mockResolvedValue(SAMPLE_INVITES)
      mockAdd.mockRejectedValue({ code: '42501' })

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.queryByTestId('admin-invites-loading')).toBeNull()
      )

      fireEvent.change(screen.getByTestId('admin-add-email-input'), {
        target: { value: 'blocked@example.com' },
      })

      await act(async () => {
        fireEvent.submit(screen.getByTestId('admin-add-form'))
      })

      await waitFor(() =>
        expect(screen.getByTestId('admin-add-error')).toBeTruthy()
      )
      expect(screen.getByTestId('admin-add-error').textContent).toContain('only Admins')
    })
  })

  describe('remove invite', () => {
    it('removes an invite optimistically and updates the list', async () => {
      mockList.mockResolvedValue(SAMPLE_INVITES)
      mockRemove.mockResolvedValue(undefined)

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.getAllByTestId('admin-invite-item')).toHaveLength(2)
      )

      await act(async () => {
        fireEvent.click(screen.getByTestId('admin-remove-btn-rider@example.com'))
      })

      expect(mockRemove).toHaveBeenCalledWith('rider@example.com')

      await waitFor(() =>
        expect(screen.getAllByTestId('admin-invite-item')).toHaveLength(1)
      )
      expect(screen.queryByText('rider@example.com')).toBeNull()
    })

    it('disables the Remove button for the signed-in user\'s own invite', async () => {
      mockList.mockResolvedValue(SAMPLE_INVITES)

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.getAllByTestId('admin-invite-item')).toHaveLength(2)
      )

      const ownRemoveBtn = screen.getByTestId(
        'admin-remove-btn-anthonyhill737@gmail.com'
      ) as HTMLButtonElement
      expect(ownRemoveBtn.disabled).toBe(true)
    })

    it('shows remove error when removeInvite rejects', async () => {
      mockList.mockResolvedValue(SAMPLE_INVITES)
      mockRemove.mockRejectedValue({ code: '42501' })

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={vi.fn()} />)

      await waitFor(() =>
        expect(screen.getAllByTestId('admin-invite-item')).toHaveLength(2)
      )

      await act(async () => {
        fireEvent.click(screen.getByTestId('admin-remove-btn-rider@example.com'))
      })

      await waitFor(() =>
        expect(screen.getByTestId('admin-remove-error')).toBeTruthy()
      )
    })
  })

  describe('navigation', () => {
    it('calls onBack when the back button is clicked', async () => {
      mockList.mockResolvedValue([])
      const onBack = vi.fn()

      render(<InviteManagementScreen session={ADMIN_SESSION} onBack={onBack} />)

      fireEvent.click(screen.getByTestId('admin-back-btn'))

      expect(onBack).toHaveBeenCalledOnce()
    })
  })
})
