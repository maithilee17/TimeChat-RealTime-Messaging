import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  CalendarClock,
  ChevronDown,
  MessageCircle,
  Plus,
  Search,
  Send,
  WifiOff
} from 'lucide-react'
import { useAuth } from '../state/AuthContext'
import { useToast } from '../state/ToastContext'
import { Avatar, EmptyState, ErrorBanner, Spinner } from '../components/ui'
import { NewConversationModal } from '../components/NewConversationModal'
import { ScheduleDialog } from '../components/ScheduleDialog'
import { useConversationInbox } from '../hooks/useConversationInbox'
import { useConversationHistory } from '../hooks/useConversationHistory'
import { useChatSocket } from '../hooks/useChatSocket'
import { useTypingIndicator } from '../hooks/useTypingIndicator'

const formatTime = value =>
  new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' }).format(new Date(value))
const formatDay = value => {
  const date = new Date(value)
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return 'Today'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return new Intl.DateTimeFormat([], {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
  }).format(date)
}

export function ChatPage() {
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const notify = useToast()

  const [compose, setCompose] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [showScrollBottom, setShowScrollBottom] = useState(false)
  const [isDocumentVisible, setIsDocumentVisible] = useState(
    typeof document !== 'undefined' ? !document.hidden : true
  )

  const feedRef = useRef(null)
  const textareaRef = useRef(null)
  const isNearBottomRef = useRef(true)

  // Auto-resize composer textarea to fit message draft
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }, [compose])

  // 1. Inbox management hook
  const {
    conversations,
    filteredConversations,
    loading: inboxLoading,
    error: inboxError,
    query,
    setQuery,
    loadConversations,
    handleInboxEvent,
    markConversationAsRead,
    addConversation,
    otherMember
  } = useConversationInbox({
    currentUserId: user?.id,
    activeConversationId: conversationId,
    isDocumentVisible,
    notify
  })

  // 2. Message history hook
  const {
    messages,
    loading: historyLoading,
    loadingOlder,
    hasMore,
    sending,
    loadOlderHistory,
    recoverMissedMessages,
    addIncomingMessage,
    sendMessage
  } = useConversationHistory({
    conversationId,
    notify
  })

  // 3. Socket hook (user queue + active conversation topic)
  const handleConversationMessage = useCallback(
    message => {
      addIncomingMessage(message)
      // If visible and active, acknowledge read
      if (isDocumentVisible && conversationId === message.conversationId) {
        markConversationAsRead(conversationId, message.id)
      }
    },
    [addIncomingMessage, isDocumentVisible, conversationId, markConversationAsRead]
  )

  const handleReconnect = useCallback(() => {
    loadConversations()
    if (conversationId) {
      recoverMissedMessages(conversationId)
    }
  }, [loadConversations, conversationId, recoverMissedMessages])

  // 4. Typing indicator ref to break circular hook dependency
  const typingHandlerRef = useRef(null)

  const handleSocketTypingEvent = useCallback(event => {
    if (typingHandlerRef.current) {
      typingHandlerRef.current(event)
    }
  }, [])

  const { connected, connectionStatus, publish } = useChatSocket({
    conversationId,
    onInboxEvent: handleInboxEvent,
    onConversationMessage: handleConversationMessage,
    onTypingEvent: handleSocketTypingEvent,
    onReconnect: handleReconnect
  })

  const publishTyping = useCallback(
    ({ conversationId: targetId, typing }) => {
      publish({
        destination: `/app/conversations/${targetId}/typing`,
        body: JSON.stringify({ typing })
      })
    },
    [publish]
  )

  const { isPartnerTyping, handleTypingEvent, onUserTyping, stopTyping } = useTypingIndicator({
    conversationId,
    currentUserId: user?.id,
    publishTyping
  })

  useEffect(() => {
    typingHandlerRef.current = handleTypingEvent
  }, [handleTypingEvent])

  // Document visibility tracking for unread reconciliation
  useEffect(() => {
    if (typeof document === 'undefined') return

    const handleVisibilityChange = () => {
      const visible = !document.hidden
      setIsDocumentVisible(visible)
      if (visible && conversationId && messages.length > 0) {
        const latestId = messages[messages.length - 1]?.id
        markConversationAsRead(conversationId, latestId)
      }
    }

    const handleFocus = () => {
      setIsDocumentVisible(true)
      if (conversationId && messages.length > 0) {
        const latestId = messages[messages.length - 1]?.id
        markConversationAsRead(conversationId, latestId)
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('focus', handleFocus)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('focus', handleFocus)
    }
  }, [conversationId, messages, markConversationAsRead])

  // Mark read when conversation opens or messages load
  useEffect(() => {
    if (conversationId && messages.length > 0 && isDocumentVisible) {
      const latestId = messages[messages.length - 1]?.id
      markConversationAsRead(conversationId, latestId)
    }
  }, [conversationId, messages, isDocumentVisible, markConversationAsRead])

  // Scroll management
  const handleScroll = useCallback(() => {
    const el = feedRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    const nearBottom = distanceFromBottom < 100
    isNearBottomRef.current = nearBottom
    setShowScrollBottom(!nearBottom)
  }, [])

  const scrollToBottom = useCallback((smooth = true) => {
    const el = feedRef.current
    if (!el) return
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto'
      })
    } else {
      el.scrollTop = el.scrollHeight
    }
    setShowScrollBottom(false)
  }, [])

  // Auto-scroll on initial load or if user is already near bottom
  useEffect(() => {
    if (isNearBottomRef.current) {
      scrollToBottom(false)
    }
  }, [messages.length, scrollToBottom])

  // Load older messages with scroll position preservation
  const handleLoadOlder = async () => {
    const el = feedRef.current
    const prevScrollHeight = el?.scrollHeight || 0
    const prevScrollTop = el?.scrollTop || 0

    const count = await loadOlderHistory()
    if (count && count > 0 && el) {
      requestAnimationFrame(() => {
        const newScrollHeight = el.scrollHeight
        el.scrollTop = prevScrollTop + (newScrollHeight - prevScrollHeight)
      })
    }
  }

  // Send message
  async function handleSend(event) {
    if (event) event.preventDefault()
    stopTyping()
    const content = compose.trim()
    if (!content || sending) return

    try {
      await sendMessage(content)
      setCompose('')
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto'
      }
      scrollToBottom(true)
      loadConversations()
    } catch {
      // Error notification handled in hook
    }
  }

  const selected = conversations.find(c => c.id === conversationId)

  return (
    <div className={`chat-layout ${conversationId ? 'conversation-open' : ''}`}>
      <aside className="conversation-panel">
        <header>
          <div>
            <p className="eyebrow">INBOX</p>
            <h1>Messages</h1>
          </div>
          <button
            className="icon-button accent"
            onClick={() => setNewOpen(true)}
            aria-label="New conversation"
          >
            <Plus />
          </button>
        </header>

        <div className="search-field">
          <Search />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
          />
        </div>

        {inboxError && <ErrorBanner onRetry={loadConversations}>{inboxError}</ErrorBanner>}

        <div className="conversation-list">
          {inboxLoading ? (
            <Spinner />
          ) : (
            filteredConversations.map(conversation => {
              const person = otherMember(conversation)
              return (
                <button
                  key={conversation.id}
                  onClick={() => navigate(`/chat/${conversation.id}`)}
                  className={conversation.id === conversationId ? 'active' : ''}
                >
                  <Avatar name={person?.displayName} />
                  <span className="conversation-copy">
                    <span>
                      <strong>{person?.displayName}</strong>
                      {conversation.unreadCount > 0 ? (
                        <b
                          className="unread-badge"
                          aria-label={`${conversation.unreadCount} unread messages`}
                        >
                          {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                        </b>
                      ) : (
                        <time>
                          {conversation.lastMessageAt && formatTime(conversation.lastMessageAt)}
                        </time>
                      )}
                    </span>
                    <small>{conversation.lastMessage || 'Start the conversation'}</small>
                  </span>
                </button>
              )
            })
          )}
          {!inboxLoading && !filteredConversations.length && (
            <p className="muted centered">
              {query ? `No conversations matching "${query}"` : 'No conversations yet.'}
            </p>
          )}
        </div>
      </aside>

      <section className="chat-stage">
        {!selected ? (
          <EmptyState icon={MessageCircle} title="Your conversations live here">
            Choose a conversation or start a new one. Messages are securely saved and ready on every
            device.
          </EmptyState>
        ) : (
          <>
            <header className="chat-header">
              <button
                className="mobile-back"
                onClick={() => navigate('/chat')}
                aria-label="Back"
                title="Back to conversations"
              >
                ‹
              </button>
              <Avatar name={otherMember(selected)?.displayName} />
              <div className="chat-header-info">
                <strong>{otherMember(selected)?.displayName}</strong>
                <span className="connection-status">
                  <span
                    className={`status-dot ${
                      connected
                        ? 'online'
                        : connectionStatus === 'reconnecting'
                          ? 'reconnecting'
                          : 'offline'
                    }`}
                    aria-hidden="true"
                  />
                  <small
                    className={
                      connected
                        ? 'online'
                        : connectionStatus === 'reconnecting'
                          ? 'reconnecting'
                          : 'offline'
                    }
                  >
                    {connected
                      ? 'Connected'
                      : connectionStatus === 'reconnecting'
                        ? 'Reconnecting…'
                        : 'Offline'}
                  </small>
                </span>
              </div>
              {!connected && (
                <WifiOff
                  className="offline-icon"
                  aria-label="Connection offline"
                  title="Connection offline"
                />
              )}
            </header>

            <div
              className="message-feed"
              ref={feedRef}
              onScroll={handleScroll}
              aria-live="polite"
              style={{ position: 'relative' }}
            >
              {hasMore && (
                <div style={{ textAlign: 'center', padding: '0.75rem' }}>
                  <button
                    className="button secondary"
                    onClick={handleLoadOlder}
                    disabled={loadingOlder}
                    style={{ fontSize: '0.85rem', padding: '0.35rem 0.75rem' }}
                  >
                    {loadingOlder ? 'Loading older…' : 'Load older messages'}
                  </button>
                </div>
              )}

              {!messages.length && !historyLoading && (
                <EmptyState icon={MessageCircle} title="A fresh conversation">
                  Say hello, or schedule something for the perfect moment.
                </EmptyState>
              )}

              {historyLoading && !messages.length && <Spinner />}

              {messages.map((message, index) => {
                const mine = message.sender?.id === user?.id
                const showDay =
                  index === 0 || formatDay(messages[index - 1].sentAt) !== formatDay(message.sentAt)
                return (
                  <div key={message.id}>
                    {showDay && (
                      <div className="day-divider">
                        <span>{formatDay(message.sentAt)}</span>
                      </div>
                    )}
                    <div className={`message-row ${mine ? 'mine' : ''}`}>
                      {!mine && <Avatar name={message.sender?.displayName} size="sm" />}
                      <div className="message-bubble">
                        <p>{message.content}</p>
                        <span>
                          {formatTime(message.sentAt)}
                          {message.sourceScheduledMessageId && (
                            <CalendarClock
                              aria-label="Scheduled message"
                              title="Scheduled message"
                            />
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}

              {isPartnerTyping && (
                <p className="typing">{otherMember(selected)?.displayName} is typing…</p>
              )}

              {showScrollBottom && (
                <button
                  type="button"
                  className="icon-button accent scroll-bottom-btn"
                  onClick={() => scrollToBottom(true)}
                  aria-label="Scroll to bottom"
                  title="Scroll to bottom"
                >
                  <ChevronDown size={20} />
                </button>
              )}
            </div>

            <form className="composer" onSubmit={handleSend}>
              <textarea
                ref={textareaRef}
                rows="1"
                maxLength="4000"
                value={compose}
                onChange={event => {
                  setCompose(event.target.value)
                  onUserTyping()
                }}
                onBlur={stopTyping}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    if (event.nativeEvent?.isComposing) return
                    event.preventDefault()
                    handleSend(event)
                  }
                }}
                placeholder="Write a message…"
                aria-label="Message"
              />
              <button
                type="button"
                className="icon-button"
                onClick={() => setScheduleOpen(true)}
                aria-label="Schedule message"
                title="Schedule message"
              >
                <CalendarClock />
              </button>
              <button
                className="send-button"
                disabled={!compose.trim() || sending}
                aria-label="Send message"
                title="Send message"
              >
                <Send />
              </button>
            </form>
          </>
        )}
      </section>

      {newOpen && (
        <NewConversationModal
          onClose={() => setNewOpen(false)}
          notify={notify}
          onCreated={conversation => {
            setNewOpen(false)
            addConversation(conversation)
            navigate(`/chat/${conversation.id}`)
          }}
        />
      )}

      {scheduleOpen && (
        <ScheduleDialog
          conversationId={conversationId}
          draft={compose}
          onClose={() => setScheduleOpen(false)}
          notify={notify}
          onSaved={() => {
            setScheduleOpen(false)
            setCompose('')
          }}
        />
      )}
    </div>
  )
}
