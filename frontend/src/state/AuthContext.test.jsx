import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from './AuthContext'
import { api } from '../services/api'

vi.mock('../services/api', () => ({
  api: { get: vi.fn(), post: vi.fn() }
}))

function Probe() {
  const { user, loading, logout } = useAuth()
  if (loading) return <span>restoring</span>
  return (
    <div>
      <span>{user?.displayName || 'signed out'}</span>
      {user && <button onClick={logout}>Log out</button>}
    </div>
  )
}

describe('AuthProvider', () => {
  beforeEach(() => vi.clearAllMocks())

  it('restores the authenticated user from the HttpOnly-cookie backed endpoint', async () => {
    api.get.mockResolvedValueOnce({ data: { id: '1', displayName: 'Jiya' } })
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    )
    expect(screen.getByText('restoring')).toBeInTheDocument()
    expect(await screen.findByText('Jiya')).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledWith('/api/auth/me')
  })

  it('clears only this page context after the server logout succeeds', async () => {
    api.get.mockResolvedValueOnce({ data: { id: '2', displayName: 'Maithilee' } })
    api.post.mockResolvedValueOnce({})
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    )
    await screen.findByText('Maithilee')
    await userEvent.click(screen.getByRole('button', { name: 'Log out' }))
    await waitFor(() => expect(screen.getByText('signed out')).toBeInTheDocument())
    expect(api.post).toHaveBeenCalledWith('/api/auth/logout', {})
  })
})
