import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { api } from '../services/api'

const AuthContext = createContext(null)
const CHANNEL_NAME = 'timechat-auth'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const channel = useRef(null)

  const restore = useCallback(async () => {
    try {
      setUser((await api.get('/api/auth/me')).data)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    restore()
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel(CHANNEL_NAME)
      channel.current.onmessage = event => {
        if (event.data === 'session-changed') restore()
      }
    }
    const refreshOnFocus = () => restore()
    window.addEventListener('focus', refreshOnFocus)
    return () => {
      window.removeEventListener('focus', refreshOnFocus)
      channel.current?.close()
    }
  }, [restore])

  const notifyOtherWindows = () => channel.current?.postMessage('session-changed')

  const login = async data => {
    const response = await api.post('/api/auth/login', data)
    setUser(response.data)
    notifyOtherWindows()
  }

  const register = async data => {
    const response = await api.post('/api/auth/register', data)
    setUser(response.data)
    notifyOtherWindows()
  }

  const logout = async () => {
    try {
      await api.post('/api/auth/logout', {})
    } finally {
      setUser(null)
      notifyOtherWindows()
    }
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
