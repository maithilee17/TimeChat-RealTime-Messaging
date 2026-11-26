import { useEffect, useState } from 'react'
import { Search, UserPlus } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { Avatar, Modal, Spinner } from './ui'

export function NewConversationModal({ onClose, onCreated, notify }) {
  const [q, setQ] = useState('')
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let active = true
    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const response = await api.get('/api/users/search', { params: { q: q.trim() } })
        if (active) {
          setUsers(response.data.content || [])
        }
      } catch (e) {
        if (active && notify) notify(errorMessage(e), 'error')
      } finally {
        if (active) setLoading(false)
      }
    }, 250)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [q, notify])

  async function start(id) {
    setLoading(true)
    try {
      const r = await api.post('/api/conversations', { participantId: id })
      onCreated(r.data)
    } catch (e) {
      if (notify) notify(errorMessage(e), 'error')
      setLoading(false)
    }
  }

  return (
    <Modal title="Start a conversation" onClose={onClose}>
      <div className="search-field">
        <Search />
        <input
          autoFocus
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search by name or email"
          aria-label="Search users"
        />
      </div>
      <div className="user-results">
        {loading && <Spinner />}
        {!loading &&
          users.map(u => (
            <button
              key={u.id}
              className="user-row"
              onClick={() => start(u.id)}
              title={`Start conversation with ${u.displayName}`}
            >
              <Avatar name={u.displayName} />
              <span>
                <strong>{u.displayName}</strong>
                <small>{u.email}</small>
              </span>
              <UserPlus aria-hidden="true" />
            </button>
          ))}
        {!loading && !users.length && (
          <p className="muted centered">
            {q.trim() ? 'No matching people found.' : 'No matching people.'}
          </p>
        )}
      </div>
    </Modal>
  )
}
