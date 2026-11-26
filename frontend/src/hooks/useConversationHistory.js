import { useEffect, useRef, useState, useCallback } from 'react'
import { api, errorMessage } from '../services/api'

export function useConversationHistory({ conversationId, notify }) {
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [hasHistoryGap, setHasHistoryGap] = useState(false)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  const activeConversationIdRef = useRef(conversationId)
  const notifyRef = useRef(notify)
  const messagesRef = useRef(messages)

  useEffect(() => {
    activeConversationIdRef.current = conversationId
  }, [conversationId])

  useEffect(() => {
    notifyRef.current = notify
  }, [notify])

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  // Initial load when conversationId changes
  const loadInitialHistory = useCallback(async targetId => {
    const cid = targetId || activeConversationIdRef.current
    if (!cid) {
      setMessages([])
      setHasMore(false)
      return
    }

    setLoading(true)
    setError('')
    try {
      const response = await api.get(`/api/conversations/${cid}/messages`, {
        params: { page: 0, size: 50 }
      })
      if (activeConversationIdRef.current === cid) {
        const items = response.data.content || []
        setMessages([...items].reverse())
        setHasMore(items.length >= 50)
      }
    } catch (err) {
      if (activeConversationIdRef.current === cid) {
        const msg = errorMessage(err)
        setError(msg)
        if (notifyRef.current) notifyRef.current(msg, 'error')
      }
    } finally {
      if (activeConversationIdRef.current === cid) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    loadInitialHistory(conversationId)
  }, [conversationId, loadInitialHistory])

  // Load older messages using cursor pagination
  const loadOlderHistory = useCallback(async () => {
    const cid = activeConversationIdRef.current
    if (!cid || loadingOlder || !hasMore || messages.length === 0) return null

    const oldestMessageId = messages[0].id
    setLoadingOlder(true)
    try {
      const response = await api.get(`/api/conversations/${cid}/messages`, {
        params: { before: oldestMessageId, size: 50 }
      })

      if (activeConversationIdRef.current === cid) {
        const olderItems = response.data.content || []
        if (olderItems.length === 0) {
          setHasMore(false)
          return 0
        }

        const reversedOlder = [...olderItems].reverse()
        setMessages(current => {
          const existingIds = new Set(current.map(m => m.id))
          const newUniqueOlder = reversedOlder.filter(m => !existingIds.has(m.id))
          return [...newUniqueOlder, ...current]
        })

        if (olderItems.length < 50) {
          setHasMore(false)
        }
        return olderItems.length
      }
      return 0
    } catch (err) {
      if (activeConversationIdRef.current === cid) {
        const msg = errorMessage(err)
        if (notifyRef.current) notifyRef.current(msg, 'error')
      }
      return 0
    } finally {
      if (activeConversationIdRef.current === cid) {
        setLoadingOlder(false)
      }
    }
  }, [loadingOlder, hasMore, messages])

  // Add an incoming message from socket or outbox event
  const addIncomingMessage = useCallback(message => {
    if (!message || message.conversationId !== activeConversationIdRef.current) return
    setMessages(current => {
      if (current.some(m => m.id === message.id)) return current
      return [...current, message]
    })
  }, [])

  // Send an outgoing message via REST
  const sendMessage = useCallback(
    async content => {
      const trimmed = content?.trim()
      const cid = activeConversationIdRef.current
      if (!trimmed || !cid || sending) return null

      setSending(true)
      try {
        const response = await api.post(`/api/conversations/${cid}/messages`, { content: trimmed })
        const created = response.data
        addIncomingMessage(created)
        return created
      } catch (err) {
        const msg = errorMessage(err)
        if (notifyRef.current) notifyRef.current(msg, 'error')
        throw err
      } finally {
        setSending(false)
      }
    },
    [sending, addIncomingMessage]
  )

  // Recover missed messages on reconnection using bounded cursor/page pagination
  // Fetches up to maxPages (e.g. 4 pages = 200 messages) until finding an overlapping message ID,
  // preventing message gaps and avoiding unbounded loops.
  const recoverMissedMessages = useCallback(async targetId => {
    const cid = targetId || activeConversationIdRef.current
    if (!cid) return 0

    try {
      const maxPages = 4
      const pageSize = 50
      let page = 0
      let accumulated = []
      let overlapFound = false

      const currentIds = new Set(messagesRef.current.map(m => m.id))

      while (page < maxPages && !overlapFound) {
        const response = await api.get(`/api/conversations/${cid}/messages`, {
          params: { page, size: pageSize }
        })
        if (activeConversationIdRef.current !== cid) return 0

        const items = response.data?.content || []
        if (items.length === 0) break

        accumulated.push(...items)

        if (currentIds.size > 0 && items.some(m => currentIds.has(m.id))) {
          overlapFound = true
          break
        }

        if (items.length < pageSize) break
        page++
      }

      if (activeConversationIdRef.current === cid && accumulated.length > 0) {
        if (!overlapFound && currentIds.size > 0 && accumulated.length >= maxPages * pageSize) {
          // More than 200 messages arrived: avoid creating a silent gap between disparate message chunks.
          // Anchor to the latest contiguous block and mark recoverable gap state.
          setHasHistoryGap(true)
          setHasMore(true)
          setMessages([...accumulated].reverse())
          if (notifyRef.current) {
            notifyRef.current(
              'More than 200 messages arrived while disconnected. Showing latest messages; scroll up to load continuous earlier history.',
              'info'
            )
          }
        } else {
          setHasHistoryGap(false)
          setMessages(current => {
            const map = new Map()
            current.forEach(m => map.set(m.id, m))
            const ascRecovered = [...accumulated].reverse()
            ascRecovered.forEach(m => map.set(m.id, m))
            return Array.from(map.values()).sort((a, b) => {
              const timeDiff = new Date(a.sentAt || 0).getTime() - new Date(b.sentAt || 0).getTime()
              if (timeDiff !== 0) return timeDiff
              return (a.id || '').localeCompare(b.id || '')
            })
          })
        }
      }
      return accumulated.length
    } catch (err) {
      console.warn('Failed to recover missed messages on reconnect', err)
      return 0
    }
  }, [])

  return {
    messages,
    loading,
    loadingOlder,
    hasMore,
    hasHistoryGap,
    error,
    sending,
    loadInitialHistory,
    loadOlderHistory,
    recoverMissedMessages,
    addIncomingMessage,
    sendMessage
  }
}
