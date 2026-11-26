import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { AuthPage } from './AuthPage'

const mockLogin = vi.fn()
const mockRegister = vi.fn()

vi.mock('../state/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    login: mockLogin,
    register: mockRegister
  })
}))

describe('AuthPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates and submits registration fields', async () => {
    render(
      <MemoryRouter>
        <AuthPage mode="register" />
      </MemoryRouter>
    )
    expect(screen.getByRole('heading', { name: /create your account/i })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/display name/i), 'Mihir')
    await userEvent.type(screen.getByLabelText(/email address/i), 'mihir@example.com')
    await userEvent.type(screen.getByLabelText(/^password/i), 'password123')
    expect(screen.getByRole('button', { name: /create account/i })).toBeEnabled()
  })

  it('renders login mode with sign in heading and required inputs', async () => {
    render(
      <MemoryRouter>
        <AuthPage mode="login" />
      </MemoryRouter>
    )
    expect(screen.getByRole('heading', { name: /sign in to timechat/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/^password/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/display name/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })

  it('toggles password visibility between password and text', async () => {
    render(
      <MemoryRouter>
        <AuthPage mode="login" />
      </MemoryRouter>
    )
    const passwordInput = screen.getByLabelText(/^password/i)
    expect(passwordInput).toHaveAttribute('type', 'password')

    const toggleButton = screen.getByRole('button', { name: /show password/i })
    await userEvent.click(toggleButton)
    expect(passwordInput).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: /hide password/i })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /hide password/i }))
    expect(passwordInput).toHaveAttribute('type', 'password')
  })
})
