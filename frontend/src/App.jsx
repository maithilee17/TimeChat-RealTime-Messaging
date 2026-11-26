import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './state/AuthContext'
import { AuthPage } from './pages/AuthPage'
import { AppShell } from './components/AppShell'
import { ChatPage } from './pages/ChatPage'
import { ScheduledPage } from './pages/ScheduledPage'
import { ProfilePage } from './pages/ProfilePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { Spinner } from './components/ui'

function Protected() {
  const { user, loading } = useAuth()
  if (loading)
    return (
      <div className="center-screen">
        <Spinner />
        <p>Opening TimeChat…</p>
      </div>
    )
  return user ? <AppShell /> : <Navigate to="/login" replace />
}
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route element={<Protected />}>
        <Route index element={<Navigate to="/chat" replace />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/chat/:conversationId" element={<ChatPage />} />
        <Route path="/scheduled" element={<ScheduledPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
