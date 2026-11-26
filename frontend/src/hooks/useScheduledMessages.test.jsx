import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useScheduledMessages } from './useScheduledMessages'
import { api } from '../services/api'

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn()
  },
  errorMessage: e => e.message
}))

describe('useScheduledMessages', () => {
  const notify = vi.fn()
  const onSummaryChange = vi.fn()

  const mockResponse = {
    content: [
      {
        id: 'sched-1',
        content: 'Reminder 1',
        status: 'SCHEDULED',
        scheduledFor: '2026-12-01T10:00:00Z',
        timezone: 'UTC',
        recipient: { displayName: 'Alice' }
      },
      {
        id: 'sched-2',
        content: 'Reminder 2',
        status: 'FAILED',
        scheduledFor: '2026-12-01T11:00:00Z',
        timezone: 'UTC',
        recipient: { displayName: 'Bob' },
        failureReason: 'Delivery timed out'
      }
    ],
    page: 0,
    size: 20,
    totalElements: 2,
    totalPages: 1
  }

  beforeEach(() => {
    vi.clearAllMocks()
    api.get.mockResolvedValue({ data: mockResponse })
  })

  it('loads paginated scheduled messages on mount', async () => {
    const { result } = renderHook(() => useScheduledMessages({ notify, onSummaryChange }))

    await act(async () => {})

    expect(result.current.items).toHaveLength(2)
    expect(result.current.totalElements).toBe(2)
    expect(result.current.totalPages).toBe(1)
    expect(result.current.loading).toBe(false)
  })

  it('changes status filter and reloads with target status', async () => {
    const { result } = renderHook(() => useScheduledMessages({ notify, onSummaryChange }))
    await act(async () => {})

    await act(async () => {
      result.current.setStatus('FAILED')
    })

    expect(result.current.status).toBe('FAILED')
    expect(api.get).toHaveBeenLastCalledWith(
      '/api/scheduled-messages',
      expect.objectContaining({
        params: expect.objectContaining({ status: 'FAILED' })
      })
    )
  })

  it('cancels a scheduled message and triggers reload', async () => {
    api.delete.mockResolvedValue({})
    const { result } = renderHook(() => useScheduledMessages({ notify, onSummaryChange }))
    await act(async () => {})

    let success
    await act(async () => {
      success = await result.current.cancelMessage({ id: 'sched-1' })
    })

    expect(success).toBe(true)
    expect(api.delete).toHaveBeenCalledWith('/api/scheduled-messages/sched-1')
    expect(notify).toHaveBeenCalledWith('Scheduled message cancelled')
    expect(onSummaryChange).toHaveBeenCalled()
  })

  it('retries a failed scheduled message and triggers reload', async () => {
    api.post.mockResolvedValue({ data: { id: 'sched-2', status: 'SCHEDULED' } })
    const { result } = renderHook(() => useScheduledMessages({ notify, onSummaryChange }))
    await act(async () => {})

    let success
    await act(async () => {
      success = await result.current.retryMessage('sched-2', '2026-12-02T10:00:00Z', 'UTC')
    })

    expect(success).toBe(true)
    expect(api.post).toHaveBeenCalledWith('/api/scheduled-messages/sched-2/retry', {
      scheduledFor: '2026-12-02T10:00:00Z',
      timezone: 'UTC'
    })
    expect(notify).toHaveBeenCalledWith('Scheduled message queued for retry')
    expect(onSummaryChange).toHaveBeenCalled()
  })

  it('updates schedule state in place when receiving a live STOMP schedule event', async () => {
    const { result } = renderHook(() => useScheduledMessages({ notify, onSummaryChange }))
    await act(async () => {})
    expect(result.current.items[0].status).toBe('SCHEDULED')

    act(() => {
      result.current.handleScheduleEvent({
        type: 'SCHEDULE_SENT',
        schedule: {
          ...result.current.items[0],
          status: 'SENT',
          deliveredAt: '2026-12-01T10:00:05Z'
        }
      })
    })

    expect(result.current.items[0].status).toBe('SENT')
    expect(onSummaryChange).toHaveBeenCalled()
  })
})
