import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { api, errorMessage } from '../services/api'

export function useConversationInbox({
  currentUserId,
  activeConversationId,
  isDocumentVisible,
  notify: _notify
}) {
  const [conversations, setConversations] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  const activeConversationIdRef = useRef(activeConversationId)
  const isDocumentVisibleRef = useRef(isDocumentVisible)

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId
  }, [activeConversationId])
  useEffect(() => {
    isDocumentVisibleRef.current = isDocumentVisible
  }, [isDocumentVisible])

  const loadConversations = useCallback(async () => {
    try {
      const response = await api.get('/api/conversations')
      setConversations(response.data || [])
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadConversations()
  }, [loadConversations])

  // Explicit mark-read API call
  const markConversationAsRead = useCallback(async (conversationId, messageId) => {
    if (!conversationId) return
    try {
      await api.post(`/api/conversations/${conversationId}/read`, { messageId: messageId || null })
      setConversations(current =>
        current.map(c => {
          if (c.id === conversationId) {
            return { ...c, unreadCount: 0 }
          }
          return c
        })
      )
    } catch (err) {
      console.warn('Failed to mark conversation read', err)
    }
  }, [])

  // Handle incoming inbox event from WebSocket /user/queue/inbox
  const handleInboxEvent = useCallback(
    event => {
      if (!event) return

      if (event.type === 'INBOX_MESSAGE') {
        const { conversationId, message, sentAt, unreadCount } = event
        const isActiveAndVisible =
          conversationId === activeConversationIdRef.current && isDocumentVisibleRef.current

        setConversations(current => {
          const index = current.findIndex(c => c.id === conversationId)
          if (index === -1) {
            // New conversation not yet in list; refresh list
            loadConversations()
            return current
          }

          const existing = current[index]
          const updated = {
            ...existing,
            lastMessage: message?.content || existing.lastMessage,
            lastMessageAt: sentAt || message?.sentAt || existing.lastMessageAt,
            unreadCount: isActiveAndVisible ? 0 : unreadCount
          }

          // If active and visible, trigger explicit mark-read so server acknowledges
          if (isActiveAndVisible && message?.id) {
            markConversationAsRead(conversationId, message.id)
          }

          // Move active conversation to the top
          const rest = current.filter((_, i) => i !== index)
          return [updated, ...rest]
        })
      } else if (event.type === 'INBOX_CONVERSATION_CREATED') {
        if (event.conversation) {
          setConversations(current => {
            if (current.some(c => c.id === event.conversation.id)) return current
            return [event.conversation, ...current]
          })
        } else {
          loadConversations()
        }
      } else if (event.type === 'INBOX_CONVERSATION_READ') {
        const { conversationId, unreadCount } = event
        setConversations(current =>
          current.map(c => {
            if (c.id === conversationId) {
              return { ...c, unreadCount: unreadCount || 0 }
            }
            return c
          })
        )
      }
    },
    [loadConversations, markConversationAsRead]
  )

  // Deduplicate and insert conversation from local creation modal
  const addConversation = useCallback(conversation => {
    if (!conversation) return
    setConversations(current => {
      const exists = current.some(c => c.id === conversation.id)
      if (exists) return current
      return [conversation, ...current]
    })
  }, [])

  // Partner finder
  const otherMember = useCallback(
    conversation => {
      return (
        conversation?.members?.find(member => member.id !== currentUserId) ||
        conversation?.members?.[0]
      )
    },
    [currentUserId]
  )

  // Filtered list
  const filteredConversations = useMemo(() => {
    return conversations.filter(conversation => {
      const person = otherMember(conversation)
      return (
        !query ||
        `${person?.displayName} ${person?.email}`.toLowerCase().includes(query.toLowerCase())
      )
    })
  }, [conversations, query, otherMember])

  return {
    conversations,
    filteredConversations,
    loading,
    error,
    query,
    setQuery,
    loadConversations,
    handleInboxEvent,
    markConversationAsRead,
    addConversation,
    otherMember
  }
}
