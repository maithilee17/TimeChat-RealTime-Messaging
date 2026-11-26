import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useTypingIndicator } from './useTypingIndicator'

describe('useTypingIndicator', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('throttles outgoing typing: true publications', () => {
    const publishTyping = vi.fn()
    const { result } = renderHook(() =>
      useTypingIndicator({
        conversationId: 'conv-1',
        currentUserId: 'user-alice',
        publishTyping
      })
    )

    // User types 3 characters rapidly
    act(() => {
      result.current.onUserTyping()
      result.current.onUserTyping()
      result.current.onUserTyping()
    })

    // Should only publish once initially, not on every keystroke
    expect(publishTyping).toHaveBeenCalledTimes(1)
    expect(publishTyping).toHaveBeenCalledWith({ conversationId: 'conv-1', typing: true })
  })

  it('sends typing: false after inactivity timeout', () => {
    const publishTyping = vi.fn()
    const { result } = renderHook(() =>
      useTypingIndicator({
        conversationId: 'conv-1',
        currentUserId: 'user-alice',
        publishTyping
      })
    )

    act(() => {
      result.current.onUserTyping()
    })
    expect(publishTyping).toHaveBeenCalledTimes(1)

    // Advance 1500ms
    act(() => {
      vi.advanceTimersByTime(1500)
    })

    expect(publishTyping).toHaveBeenCalledTimes(2)
    expect(publishTyping).toHaveBeenLastCalledWith({ conversationId: 'conv-1', typing: false })
  })

  it('auto-clears partner typing indicator after timeout', () => {
    const publishTyping = vi.fn()
    const { result } = renderHook(() =>
      useTypingIndicator({
        conversationId: 'conv-1',
        currentUserId: 'user-alice',
        publishTyping
      })
    )

    act(() => {
      result.current.handleTypingEvent({
        userId: 'user-bob',
        typing: true
      })
    })

    expect(result.current.isPartnerTyping).toBe(true)

    act(() => {
      vi.advanceTimersByTime(1800)
    })

    expect(result.current.isPartnerTyping).toBe(false)
  })

  it('clears typing indicator when switching conversation', () => {
    const publishTyping = vi.fn()
    const { result, rerender } = renderHook(
      ({ id }) =>
        useTypingIndicator({
          conversationId: id,
          currentUserId: 'user-alice',
          publishTyping
        }),
      { initialProps: { id: 'conv-1' } }
    )

    act(() => {
      result.current.handleTypingEvent({
        userId: 'user-bob',
        typing: true
      })
    })
    expect(result.current.isPartnerTyping).toBe(true)

    // Switch conversation
    rerender({ id: 'conv-2' })

    expect(result.current.isPartnerTyping).toBe(false)
  })
})
