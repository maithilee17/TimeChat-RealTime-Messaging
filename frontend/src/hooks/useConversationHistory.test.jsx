import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useConversationHistory } from './useConversationHistory'
import { api } from '../services/api'

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn()
  },
  errorMessage: e => e.message
}))

describe('useConversationHistory', () => {
  const conversationId = 'conv-123'
  const mockPage1 = {
    content: [
      { id: 'msg-3', conversationId, content: 'Message 3', sentAt: '2026-11-26T10:03:00Z' },
      { id: 'msg-2', conversationId, content: 'Message 2', sentAt: '2026-11-26T10:02:00Z' },
      { id: 'msg-1', conversationId, content: 'Message 1', sentAt: '2026-11-26T10:01:00Z' }
    ]
  }

  beforeEach(() => {
    vi.clearAllMocks()
    api.get.mockResolvedValue({ data: mockPage1 })
  })

  it('loads initial history and renders in chronological order (oldest first)', async () => {
    const { result } = renderHook(() => useConversationHistory({ conversationId, notify: vi.fn() }))

    await act(async () => {})

    expect(result.current.messages).toHaveLength(3)
    expect(result.current.messages[0].id).toBe('msg-1')
    expect(result.current.messages[2].id).toBe('msg-3')
  })

  it('prepends older messages on loadOlderHistory using cursor before oldest ID', async () => {
    // Return 50 messages to enable hasMore
    const fullPage = {
      content: Array.from({ length: 50 }, (_, i) => ({
        id: `msg-${100 - i}`,
        conversationId,
        content: `Msg ${100 - i}`,
        sentAt: `2026-11-26T10:${String(50 - i).padStart(2, '0')}:00Z`
      }))
    }
    api.get.mockResolvedValueOnce({ data: fullPage })

    const { result } = renderHook(() => useConversationHistory({ conversationId, notify: vi.fn() }))

    await act(async () => {})
    expect(result.current.hasMore).toBe(true)

    // Older page response
    const olderPage = {
      content: [
        { id: 'msg-50', conversationId, content: 'Msg 50', sentAt: '2026-11-26T09:50:00Z' },
        { id: 'msg-49', conversationId, content: 'Msg 49', sentAt: '2026-11-26T09:49:00Z' }
      ]
    }
    api.get.mockResolvedValueOnce({ data: olderPage })

    let loadedCount = 0
    await act(async () => {
      loadedCount = await result.current.loadOlderHistory()
    })

    expect(loadedCount).toBe(2)
    // api.get was called with before=oldest message ID
    expect(api.get).toHaveBeenLastCalledWith(`/api/conversations/${conversationId}/messages`, {
      params: { before: 'msg-51', size: 50 }
    })
    // Oldest item is now msg-49
    expect(result.current.messages[0].id).toBe('msg-49')
    expect(result.current.hasMore).toBe(false) // < 50 returned
  })

  it('deduplicates incoming messages with identical IDs', async () => {
    const { result } = renderHook(() => useConversationHistory({ conversationId, notify: vi.fn() }))

    await act(async () => {})
    expect(result.current.messages).toHaveLength(3)

    act(() => {
      result.current.addIncomingMessage({
        id: 'msg-3', // Already exists!
        conversationId,
        content: 'Duplicate message 3'
      })
    })

    expect(result.current.messages).toHaveLength(3)

    act(() => {
      result.current.addIncomingMessage({
        id: 'msg-4', // New!
        conversationId,
        content: 'New message 4'
      })
    })

    expect(result.current.messages).toHaveLength(4)
    expect(result.current.messages[3].id).toBe('msg-4')
  })

  it('prevents stale responses from previous conversations from replacing current messages', async () => {
    let resolveFirst
    api.get.mockImplementation(url => {
      if (url.includes('conv-A')) {
        return new Promise(resolve => {
          resolveFirst = resolve
        })
      }
      return Promise.resolve({
        data: { content: [{ id: 'msg-B1', conversationId: 'conv-B', content: 'B message' }] }
      })
    })

    const { result, rerender } = renderHook(
      ({ id }) => useConversationHistory({ conversationId: id, notify: vi.fn() }),
      { initialProps: { id: 'conv-A' } }
    )

    // User immediately switches to conv-B before conv-A resolves
    rerender({ id: 'conv-B' })
    await act(async () => {})

    expect(result.current.messages).toHaveLength(1)
    expect(result.current.messages[0].id).toBe('msg-B1')

    // Now conv-A finally resolves
    await act(async () => {
      resolveFirst({
        data: { content: [{ id: 'msg-A1', conversationId: 'conv-A', content: 'A message' }] }
      })
    })

    // Stale response from conv-A must NOT overwrite conv-B!
    expect(result.current.messages[0].id).toBe('msg-B1')
  })

  it('recovers missed messages on reconnect across pages until finding overlap', async () => {
    // Initial state has msg-1
    api.get.mockResolvedValueOnce({
      data: {
        content: [
          { id: 'msg-1', conversationId, content: 'Initial Msg 1', sentAt: '2026-11-26T10:00:00Z' }
        ]
      }
    })

    const { result } = renderHook(() => useConversationHistory({ conversationId, notify: vi.fn() }))
    await act(async () => {})
    expect(result.current.messages).toHaveLength(1)
    expect(result.current.messages[0].id).toBe('msg-1')

    // Reconnection occurs: 75 messages were sent during disconnection
    // Page 0 has msg-75 to msg-26 (50 items)
    const page0Items = Array.from({ length: 50 }, (_, i) => ({
      id: `msg-${75 - i}`,
      conversationId,
      content: `Msg ${75 - i}`,
      sentAt: `2026-11-26T11:${String(50 - i).padStart(2, '0')}:00Z`
    }))
    // Page 1 has msg-25 to msg-1 (25 items, including msg-1 which overlaps!)
    const page1Items = Array.from({ length: 25 }, (_, i) => ({
      id: `msg-${25 - i}`,
      conversationId,
      content: `Msg ${25 - i}`,
      sentAt: `2026-11-26T10:${String(30 - i).padStart(2, '0')}:00Z`
    }))

    api.get.mockImplementation((url, config) => {
      if (config?.params?.page === 0) {
        return Promise.resolve({ data: { content: page0Items } })
      }
      if (config?.params?.page === 1) {
        return Promise.resolve({ data: { content: page1Items } })
      }
      return Promise.resolve({ data: { content: [] } })
    })

    await act(async () => {
      const recoveredCount = await result.current.recoverMissedMessages(conversationId)
      expect(recoveredCount).toBe(75)
    })

    // Total messages should be 75 (1 to 75 without duplicates)
    expect(result.current.messages).toHaveLength(75)
    expect(result.current.messages[0].id).toBe('msg-1')
    expect(result.current.messages[74].id).toBe('msg-75')
    expect(result.current.hasHistoryGap).toBe(false)
  })

  it('handles overflow beyond 200 messages with explicit recoverable gap state', async () => {
    const notify = vi.fn()
    api.get.mockResolvedValueOnce({
      data: {
        content: [
          { id: 'msg-1', conversationId, content: 'Old Msg 1', sentAt: '2026-11-20T10:00:00Z' }
        ]
      }
    })

    const { result } = renderHook(() => useConversationHistory({ conversationId, notify }))
    await act(async () => {})
    expect(result.current.messages).toHaveLength(1)

    // Reconnection occurs: 250 messages arrived (exceeding 200 bound)
    api.get.mockImplementation((url, config) => {
      const page = config?.params?.page ?? 0
      if (page >= 0 && page < 4) {
        const start = 250 - page * 50
        const items = Array.from({ length: 50 }, (_, i) => ({
          id: `msg-${start - i}`,
          conversationId,
          content: `Msg ${start - i}`,
          sentAt: `2026-11-26T12:${String(50 - (i % 50)).padStart(2, '0')}:00Z`
        }))
        return Promise.resolve({ data: { content: items } })
      }
      return Promise.resolve({ data: { content: [] } })
    })

    await act(async () => {
      const count = await result.current.recoverMissedMessages(conversationId)
      expect(count).toBe(200)
    })

    // Contiguous recent 200 messages loaded (msg-51 to msg-250)
    expect(result.current.messages).toHaveLength(200)
    expect(result.current.messages[0].id).toBe('msg-51')
    expect(result.current.messages[199].id).toBe('msg-250')
    // Safe recoverable gap state flagged
    expect(result.current.hasHistoryGap).toBe(true)
    expect(result.current.hasMore).toBe(true)
    expect(notify).toHaveBeenCalledWith(
      expect.stringContaining('More than 200 messages arrived'),
      'info'
    )
  })
})
