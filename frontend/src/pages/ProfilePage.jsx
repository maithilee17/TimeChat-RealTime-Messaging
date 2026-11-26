import { Clock3, KeyRound, LogOut, Mail, MapPin, ShieldCheck } from 'lucide-react'
import { useAuth } from '../state/AuthContext'
import { Avatar } from '../components/ui'

export function ProfilePage() {
  const { user, logout } = useAuth()
  if (!user) return null

  // Local time preview for user's timezone
  const localTimePreview = (() => {
    try {
      return new Intl.DateTimeFormat([], {
        timeZone: user.timezone,
        dateStyle: 'full',
        timeStyle: 'medium'
      }).format(new Date())
    } catch {
      return new Date().toLocaleString()
    }
  })()

  return (
    <div className="page profile-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">ACCOUNT</p>
          <h1>Profile & settings</h1>
          <p>Your identity, security configuration, and local timezone settings.</p>
        </div>
      </header>

      <div className="profile-container">
        {/* Identity Hero Card */}
        <section className="profile-card hero-card" aria-label="User identity">
          <div className="profile-identity">
            <Avatar name={user.displayName} />
            <div className="identity-text">
              <h2>{user.displayName}</h2>
              <span className="email-line" title={user.email}>
                <Mail size={16} aria-hidden="true" />
                <span>{user.email}</span>
              </span>
              {user.id && (
                <div className="user-id-wrapper">
                  <small className="user-id-badge" title={`User ID: ${user.id}`}>
                    ID: {user.id}
                  </small>
                </div>
              )}
            </div>
          </div>

          {/* Account Details & Settings Grid */}
          <div className="settings-list">
            <div className="setting-item">
              <MapPin aria-hidden="true" />
              <span>
                <strong>Timezone</strong>
                <small>{user.timezone}</small>
              </span>
            </div>
            <div className="setting-item">
              <Clock3 aria-hidden="true" />
              <span>
                <strong>Date and time</strong>
                <small>{localTimePreview}</small>
              </span>
            </div>
            <div className="setting-item">
              <ShieldCheck aria-hidden="true" />
              <span>
                <strong>Session security</strong>
                <small>HttpOnly cookie, CSRF protected</small>
              </span>
            </div>
            <div className="setting-item">
              <KeyRound aria-hidden="true" />
              <span>
                <strong>Password</strong>
                <small>Protected with BCrypt</small>
              </span>
            </div>
          </div>

          {/* Account Actions */}
          <div className="profile-actions-bar">
            <button
              type="button"
              className="button secondary logout-btn"
              onClick={logout}
              aria-label="Log out of your account"
            >
              <LogOut size={16} aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
