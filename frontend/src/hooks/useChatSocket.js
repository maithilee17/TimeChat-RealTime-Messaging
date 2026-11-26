import { useEffect, useRef, useState, useCallback } from 'react'
import { createSocket } from '../services/socket'

export function useChatSocket({
  conversationId,
  onInboxEvent,
  onConversationMessage,
  onTypingEvent,
  onReconnect
}) {
  const [connected, setConnected] = useState(false)
  const [connectionStatus, setConnectionStatus] = useState('offline') // 'connected' | 'reconnecting' | 'offline'
  const socketRef = useRef(null)
  const hasConnectedOnce = useRef(false)
  const convSubRef = useRef(null)
  const typingSubRef = useRef(null)
  const inboxSubRef = useRef(null)

  // Keep latest callbacks in refs to avoid stale closures
  const onInboxEventRef = useRef(onInboxEvent)
  const onConversationMessageRef = useRef(onConversationMessage)
  const onTypingEventRef = useRef(onTypingEvent)
  const onReconnectRef = useRef(onReconnect)

  useEffect(() => {
    onInboxEventRef.current = onInboxEvent
  }, [onInboxEvent])
  useEffect(() => {
    onConversationMessageRef.current = onConversationMessage
  }, [onConversationMessage])
  useEffect(() => {
    onTypingEventRef.current = onTypingEvent
  }, [onTypingEvent])
  useEffect(() => {
    onReconnectRef.current = onReconnect
  }, [onReconnect])

  // Initialize and manage socket client lifecycle
  useEffect(() => {
    let client = null
    let cancelled = false

    function initClient() {
      if (cancelled) return
      client = createSocket({
        onConnect: () => {
          if (cancelled) return
          setConnected(true)
          setConnectionStatus('connected')
          if (hasConnectedOnce.current && onReconnectRef.current) {
            onReconnectRef.current()
          }
          hasConnectedOnce.current = true

          // Subscribe to user inbox destination
          if (inboxSubRef.current) inboxSubRef.current.unsubscribe()
          inboxSubRef.current = client.subscribe('/user/queue/inbox', frame => {
            try {
              const data = JSON.parse(frame.body)
              if (onInboxEventRef.current) onInboxEventRef.current(data)
            } catch (e) {
              console.error('Failed to parse inbox event', e)
            }
          })
        },
        onDisconnect: () => {
          if (cancelled) return
          setConnected(false)
          setConnectionStatus('offline')
        },
        onError: () => {
          if (cancelled) return
          setConnected(false)
          setConnectionStatus('reconnecting')
        }
      })

      socketRef.current = client
      client.activate()
    }

    initClient()

    const handleOffline = () => {
      setConnected(false)
      setConnectionStatus('offline')
      if (client) {
        client.deactivate()
      }
    }

    const handleOnline = () => {
      setConnectionStatus('reconnecting')
      initClient()
    }

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)

    return () => {
      cancelled = true
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
      if (inboxSubRef.current) inboxSubRef.current.unsubscribe()
      if (convSubRef.current) convSubRef.current.unsubscribe()
      if (typingSubRef.current) typingSubRef.current.unsubscribe()
      if (client) client.deactivate()
    }
  }, [])

  // Subscribe / unsubscribe to active conversation topics
  useEffect(() => {
    if (convSubRef.current) {
      convSubRef.current.unsubscribe()
      convSubRef.current = null
    }
    if (typingSubRef.current) {
      typingSubRef.current.unsubscribe()
      typingSubRef.current = null
    }

    if (!conversationId || !connected || !socketRef.current) return

    try {
      convSubRef.current = socketRef.current.subscribe(
        `/topic/conversations/${conversationId}`,
        frame => {
          try {
            const message = JSON.parse(frame.body)
            if (onConversationMessageRef.current) onConversationMessageRef.current(message)
          } catch (e) {
            console.error('Failed to parse conversation message', e)
          }
        }
      )

      typingSubRef.current = socketRef.current.subscribe(
        `/topic/conversations/${conversationId}/typing`,
        frame => {
          try {
            const event = JSON.parse(frame.body)
            if (onTypingEventRef.current) onTypingEventRef.current(event)
          } catch (e) {
            console.error('Failed to parse typing event', e)
          }
        }
      )
    } catch (err) {
      console.warn('Subscription error for conversation:', conversationId, err)
    }

    return () => {
      if (convSubRef.current) {
        convSubRef.current.unsubscribe()
        convSubRef.current = null
      }
      if (typingSubRef.current) {
        typingSubRef.current.unsubscribe()
        typingSubRef.current = null
      }
    }
  }, [conversationId, connected])

  const publish = useCallback(({ destination, body }) => {
    if (socketRef.current?.connected) {
      socketRef.current.publish({ destination, body })
    }
  }, [])

  return {
    connected,
    connectionStatus,
    publish,
    socketRef
  }
}
