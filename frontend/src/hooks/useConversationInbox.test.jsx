import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useConversationInbox } from './useConversationInbox'
import { api } from '../services/api'

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn()
  },
  errorMessage: e => e.message
}))

describe('useConversationInbox', () => {
  const currentUserId = 'user-alice'
  const partnerUser = { id: 'user-bob', displayName: 'Bob', email: 'bob@test.com' }
  const partnerCharlie = { id: 'user-charlie', displayName: 'Charlie', email: 'charlie@test.com' }

  const initialConversations = [
    {
      id: 'conv-1',
      members: [{ id: currentUserId, displayName: 'Alice' }, partnerUser],
      lastMessage: 'Old message',
      lastMessageAt: '2026-11-20T10:00:00Z',
      unreadCount: 0
    },
    {
      id: 'conv-2',
      members: [{ id: currentUserId, displayName: 'Alice' }, partnerCharlie],
      lastMessage: 'Hey Alice',
      lastMessageAt: '2026-11-20T09:00:00Z',
      unreadCount: 0
    }
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    api.get.mockResolvedValue({ data: initialConversations })
    api.post.mockResolvedValue({ data: {} })
  })

  it('loads conversations initially and provides partner details', async () => {
    const { result } = renderHook(() =>
      useConversationInbox({
        currentUserId,
        activeConversationId: null,
        isDocumentVisible: true,
        notify: vi.fn()
      })
    )

    await act(async () => {})

    expect(result.current.conversations).toHaveLength(2)
    expect(result.current.otherMember(result.current.conversations[0]).displayName).toBe('Bob')
  })

  it('updates preview and reorders conversation to top on incoming INBOX_MESSAGE', async () => {
    const { result } = renderHook(() =>
      useConversationInbox({
        currentUserId,
        activeConversationId: 'conv-1',
        isDocumentVisible: true,
        notify: vi.fn()
      })
    )

    await act(async () => {})

    // Message arrives for conv-2 (inactive)
    act(() => {
      result.current.handleInboxEvent({
        type: 'INBOX_MESSAGE',
        conversationId: 'conv-2',
        message: {
          id: 'msg-99',
          content: 'Brand new message from Charlie',
          sentAt: '2026-11-26T10:00:00Z'
        },
        sentAt: '2026-11-26T10:00:00Z',
        unreadCount: 1
      })
    })

    // conv-2 should now be at the top of the inbox
    expect(result.current.conversations[0].id).toBe('conv-2')
    expect(result.current.conversations[0].lastMessage).toBe('Brand new message from Charlie')
    expect(result.current.conversations[0].unreadCount).toBe(1)
  })

  it('clears unread count and calls markRead API when incoming message is in active visible conversation', async () => {
    const { result } = renderHook(() =>
      useConversationInbox({
        currentUserId,
        activeConversationId: 'conv-1',
        isDocumentVisible: true,
        notify: vi.fn()
      })
    )

    await act(async () => {})

    await act(async () => {
      result.current.handleInboxEvent({
        type: 'INBOX_MESSAGE',
        conversationId: 'conv-1',
        message: {
          id: 'msg-101',
          content: 'Live message for open chat',
          sentAt: '2026-11-26T10:05:00Z'
        },
        sentAt: '2026-11-26T10:05:00Z',
        unreadCount: 1
      })
    })

    // Because conv-1 is currently open and visible, unread count should stay 0
    expect(result.current.conversations[0].unreadCount).toBe(0)
    expect(api.post).toHaveBeenCalledWith('/api/conversations/conv-1/read', {
      messageId: 'msg-101'
    })
  })

  it('does NOT mark read when message arrives in active conversation if tab is hidden', async () => {
    const { result } = renderHook(() =>
      useConversationInbox({
        currentUserId,
        activeConversationId: 'conv-1',
        isDocumentVisible: false, // Tab is hidden!
        notify: vi.fn()
      })
    )

    await act(async () => {})

    act(() => {
      result.current.handleInboxEvent({
        type: 'INBOX_MESSAGE',
        conversationId: 'conv-1',
        message: {
          id: 'msg-102',
          content: 'Message while tab is hidden',
          sentAt: '2026-11-26T10:06:00Z'
        },
        sentAt: '2026-11-26T10:06:00Z',
        unreadCount: 2
      })
    })

    // Unread count must be preserved as 2 because tab is hidden
    expect(result.current.conversations[0].unreadCount).toBe(2)
    expect(api.post).not.toHaveBeenCalled()
  })

  it('handles INBOX_CONVERSATION_READ to synchronize unread badge across tabs', async () => {
    const { result } = renderHook(() =>
      useConversationInbox({
        currentUserId,
        activeConversationId: null,
        isDocumentVisible: true,
        notify: vi.fn()
      })
    )

    await act(async () => {})

    // First bump unread count
    act(() => {
      result.current.handleInboxEvent({
        type: 'INBOX_MESSAGE',
        conversationId: 'conv-1',
        message: { id: 'msg-103', content: 'Unread message' },
        unreadCount: 5
      })
    })
    expect(result.current.conversations[0].unreadCount).toBe(5)

    // Another tab marks conv-1 as read
    act(() => {
      result.current.handleInboxEvent({
        type: 'INBOX_CONVERSATION_READ',
        conversationId: 'conv-1',
        unreadCount: 0
      })
    })

    expect(result.current.conversations[0].unreadCount).toBe(0)
  })

  it('filters conversations by search query', async () => {
    const { result } = renderHook(() =>
      useConversationInbox({
        currentUserId,
        activeConversationId: null,
        isDocumentVisible: true,
        notify: vi.fn()
      })
    )

    await act(async () => {})

    act(() => {
      result.current.setQuery('Charlie')
    })

    expect(result.current.filteredConversations).toHaveLength(1)
    expect(result.current.filteredConversations[0].id).toBe('conv-2')
  })
})
