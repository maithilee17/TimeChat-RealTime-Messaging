import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ProfilePage } from './ProfilePage'

const mockLogout = vi.fn()
let mockUser = {
  id: 'a0000000-0000-0000-0000-000000000001',
  displayName: 'Alice Johnson',
  email: 'alice.johnson@example.com',
  timezone: 'America/New_York'
}

vi.mock('../state/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    logout: mockLogout
  })
}))

describe('ProfilePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUser = {
      id: 'a0000000-0000-0000-0000-000000000001',
      displayName: 'Alice Johnson',
      email: 'alice.johnson@example.com',
      timezone: 'America/New_York'
    }
  })

  it('renders user identity, email, and user ID badge', () => {
    render(<ProfilePage />)

    expect(screen.getByRole('heading', { name: 'Profile & settings' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Alice Johnson' })).toBeInTheDocument()
    expect(screen.getByText('alice.johnson@example.com')).toBeInTheDocument()
    expect(screen.getByText(/ID: a0000000-0000-0000-0000-000000000001/i)).toBeInTheDocument()
  })

  it('renders settings list with timezone and security metadata', () => {
    render(<ProfilePage />)

    const settingsList = document.querySelector('.settings-list')
    expect(settingsList).toBeInTheDocument()
    expect(settingsList).toHaveTextContent('Timezone')
    expect(settingsList).toHaveTextContent('America/New_York')
    expect(settingsList).toHaveTextContent('Session security')
    expect(settingsList).toHaveTextContent('HttpOnly cookie, CSRF protected')
    expect(settingsList).toHaveTextContent('Password')
    expect(settingsList).toHaveTextContent('Protected with BCrypt')
  })

  it('handles long names and email addresses gracefully', () => {
    mockUser = {
      id: 'long-id-123456789-abcdef',
      displayName: 'Dr. Elizabeth Alexandria Montgomery-Wellington III',
      email: 'elizabeth.alexandria.montgomery.wellington@enterprise-division.subdomain.example.com',
      timezone: 'Asia/Kolkata'
    }

    render(<ProfilePage />)

    expect(
      screen.getByRole('heading', {
        name: 'Dr. Elizabeth Alexandria Montgomery-Wellington III'
      })
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'elizabeth.alexandria.montgomery.wellington@enterprise-division.subdomain.example.com'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('Asia/Kolkata')).toBeInTheDocument()
  })

  it('calls logout when the logout button is clicked', () => {
    render(<ProfilePage />)

    const logoutBtn = screen.getByRole('button', { name: /log out/i })
    expect(logoutBtn).toBeInTheDocument()

    fireEvent.click(logoutBtn)
    expect(mockLogout).toHaveBeenCalledTimes(1)
  })

  it('returns null when user is not authenticated', () => {
    mockUser = null
    const { container } = render(<ProfilePage />)
    expect(container).toBeEmptyDOMElement()
  })
})
