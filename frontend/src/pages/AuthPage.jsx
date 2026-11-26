import { useState, useCallback } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Clock3, Eye, EyeOff, MessageCircleMore, ShieldCheck, LoaderCircle } from 'lucide-react'
import { useAuth } from '../state/AuthContext'
import { errorMessage } from '../services/api'

export function AuthPage({ mode }) {
  const registering = mode === 'register'
  const { user, login, register } = useAuth()

  const [form, setForm] = useState({
    displayName: '',
    email: '',
    password: '',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleChange = useCallback(
    (field, value) => {
      setForm(prev => ({ ...prev, [field]: value }))
      if (error) setError('')
    },
    [error]
  )

  if (user) {
    return <Navigate to="/chat" replace />
  }

  async function submit(e) {
    e.preventDefault()
    if (busy) return

    setBusy(true)
    setError('')
    try {
      if (registering) {
        await register(form)
      } else {
        await login({ email: form.email, password: form.password })
      }
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="auth-layout">
      {/* Brand & Value Proposition Column (Desktop) */}
      <section className="auth-story" aria-label="About TimeChat">
        <div className="auth-brand">
          <span>T</span>
          <span>TimeChat</span>
        </div>

        <div className="auth-story-content">
          <p className="eyebrow">YOUR CONVERSATIONS, RIGHT ON TIME</p>
          <h1>
            Talk now.
            <br />
            Deliver later.
          </h1>
          <p>
            Real-time conversation when you need it, thoughtfully scheduled messages when timing
            matters most.
          </p>

          <div className="feature-pills" role="list">
            <span role="listitem">
              <MessageCircleMore aria-hidden="true" />
              Live messaging
            </span>
            <span role="listitem">
              <Clock3 aria-hidden="true" />
              Reliable scheduling
            </span>
            <span role="listitem">
              <ShieldCheck aria-hidden="true" />
              Private by design
            </span>
          </div>
        </div>

        <small>© TimeChat. Built for conversations that respect your time.</small>
      </section>

      {/* Authentication Form Column */}
      <section className="auth-panel" aria-label={registering ? 'Account registration' : 'Sign in'}>
        <form className="auth-card" onSubmit={submit} noValidate={false}>
          {/* Mobile brand header */}
          <div className="mobile-brand" aria-hidden="true">
            <span>T</span>
            <span>TimeChat</span>
          </div>

          <header>
            <p className="eyebrow">{registering ? 'GET STARTED' : 'WELCOME BACK'}</p>
            <h2>{registering ? 'Create your account' : 'Sign in to TimeChat'}</h2>
            <p>
              {registering
                ? 'One account. Every conversation, on time.'
                : 'Continue where your conversations left off.'}
            </p>
          </header>

          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
            </div>
          )}

          {registering && (
            <label htmlFor="auth-displayName">
              Display name
              <input
                id="auth-displayName"
                required
                maxLength={80}
                value={form.displayName}
                onChange={e => handleChange('displayName', e.target.value)}
                autoComplete="name"
                placeholder="Your name"
                disabled={busy}
              />
            </label>
          )}

          <label htmlFor="auth-email">
            Email address
            <input
              id="auth-email"
              required
              type="email"
              value={form.email}
              onChange={e => handleChange('email', e.target.value)}
              autoComplete="email"
              placeholder="you@example.com"
              disabled={busy}
            />
          </label>

          <label htmlFor="auth-password">
            Password
            <div className="password-field">
              <input
                id="auth-password"
                required
                minLength={8}
                maxLength={128}
                type={showPassword ? 'text' : 'password'}
                value={form.password}
                onChange={e => handleChange('password', e.target.value)}
                autoComplete={registering ? 'new-password' : 'current-password'}
                placeholder={registering ? 'At least 8 characters' : 'Your password'}
                disabled={busy}
              />
              <button
                type="button"
                onClick={() => setShowPassword(prev => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={0}
              >
                {showPassword ? (
                  <EyeOff size={18} aria-hidden="true" />
                ) : (
                  <Eye size={18} aria-hidden="true" />
                )}
              </button>
            </div>
          </label>

          <button type="submit" className="button primary wide" disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle className="spinner" size={16} aria-hidden="true" />
                <span>{registering ? 'Creating account…' : 'Signing in…'}</span>
              </>
            ) : (
              <span>{registering ? 'Create account' : 'Sign in'}</span>
            )}
          </button>

          <p className="auth-switch">
            {registering ? 'Already have an account?' : 'New to TimeChat?'}{' '}
            <Link to={registering ? '/login' : '/register'}>
              {registering ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        </form>
      </section>
    </div>
  )
}
