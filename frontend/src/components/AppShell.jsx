import { NavLink, Outlet } from 'react-router-dom'
import { Clock3, MessageCircle, Settings, LogOut } from 'lucide-react'
import { useAuth } from '../state/AuthContext'
import { Avatar } from './ui'

export function AppShell() {
  const { user, logout } = useAuth()

  return (
    <div className="app-shell">
      <aside className="nav-rail" aria-label="Navigation Rail">
        <div className="brand-mark" aria-hidden="true" title="TimeChat">
          T
        </div>
        <nav aria-label="Primary">
          <NavLink
            to="/chat"
            className={({ isActive }) => (isActive ? 'active' : '')}
            title="Chats"
            aria-label="Chats"
          >
            <MessageCircle aria-hidden="true" />
            <span>Chats</span>
          </NavLink>
          <NavLink
            to="/scheduled"
            className={({ isActive }) => (isActive ? 'active' : '')}
            title="Scheduled"
            aria-label="Scheduled"
          >
            <Clock3 aria-hidden="true" />
            <span>Scheduled</span>
          </NavLink>
          <NavLink
            to="/profile"
            className={({ isActive }) => (isActive ? 'active' : '')}
            title="Profile"
            aria-label="Profile"
          >
            <Settings aria-hidden="true" />
            <span>Profile</span>
          </NavLink>
        </nav>
        <div className="rail-user">
          <Avatar name={user?.displayName} size="sm" title={user?.displayName || 'User'} />
          <button type="button" onClick={logout} aria-label="Log out" title="Log out">
            <LogOut aria-hidden="true" />
          </button>
        </div>
      </aside>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  )
}
