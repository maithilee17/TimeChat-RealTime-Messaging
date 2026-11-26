import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ScheduledPage } from './ScheduledPage'
import { api } from '../services/api'
import { useToast } from '../state/ToastContext'

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn()
  },
  errorMessage: e => e.message
}))

vi.mock('../services/socket', () => ({
  createSocket: () => ({
    activate: vi.fn(),
    deactivate: vi.fn(),
    subscribe: vi.fn(() => ({ unsubscribe: vi.fn() })),
    publish: vi.fn()
  })
}))

vi.mock('../state/ToastContext', () => ({
  useToast: vi.fn()
}))

describe('ScheduledPage', () => {
  const notify = vi.fn()

  const mockSummary = {
    scheduled: 1,
    processing: 0,
    sent: 2,
    failed: 1,
    cancelled: 0,
    total: 4
  }

  const mockSchedules = {
    content: [
      {
        id: 'sched-1',
        content: 'Meeting tomorrow',
        status: 'SCHEDULED',
        scheduledFor: '2026-12-01T10:00:00Z',
        timezone: 'UTC',
        attempts: 0,
        recipient: { displayName: 'Alice' }
      },
      {
        id: 'sched-2',
        content: 'Failed delivery',
        status: 'FAILED',
        scheduledFor: '2026-12-01T08:00:00Z',
        timezone: 'UTC',
        attempts: 3,
        failureReason: 'Delivery timed out. Please retry when connection is restored.',
        recipient: { displayName: 'Bob' }
      }
    ],
    page: 0,
    size: 20,
    totalElements: 2,
    totalPages: 2 // Two pages to test pagination controls
  }

  beforeEach(() => {
    vi.clearAllMocks()
    useToast.mockReturnValue(notify)
    api.get.mockImplementation(url => {
      if (url.includes('/summary')) {
        return Promise.resolve({ data: mockSummary })
      }
      return Promise.resolve({ data: mockSchedules })
    })
  })

  function renderPage() {
    return render(<ScheduledPage />)
  }

  it('renders summary cards and scheduled message items', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getByText('Meeting tomorrow')).toBeInTheDocument()
      expect(screen.getByText('Failed delivery')).toBeInTheDocument()
    })

    // Summary cards exist within summary region
    const summaryRegion = screen.getByRole('region', { name: /scheduled message summary/i })
    expect(within(summaryRegion).getByRole('button', { name: /total/i })).toBeInTheDocument()
    expect(within(summaryRegion).getByRole('button', { name: /upcoming/i })).toBeInTheDocument()
    expect(within(summaryRegion).getByRole('button', { name: /failed/i })).toBeInTheDocument()

    // Status badges
    expect(screen.getByText('SCHEDULED')).toBeInTheDocument()
    expect(screen.getByText('FAILED')).toBeInTheDocument()

    // Sanitized failure explanation is displayed
    expect(screen.getByText(/delivery timed out/i)).toBeInTheDocument()
  })

  it('filters by status when clicking status pill', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getByText('Meeting tomorrow')).toBeInTheDocument()
    })

    // Click 'Failed' filter pill
    const failedTab = screen.getByRole('tab', { name: /failed/i })
    fireEvent.click(failedTab)

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        '/api/scheduled-messages',
        expect.objectContaining({
          params: expect.objectContaining({ status: 'FAILED' })
        })
      )
    })
  })

  it('opens confirmation modal on cancel instead of browser confirm and deletes message', async () => {
    api.delete.mockResolvedValue({})
    renderPage()

    await waitFor(() => {
      expect(screen.getByText('Meeting tomorrow')).toBeInTheDocument()
    })

    // Click cancel button on SCHEDULED message
    const cancelBtn = screen.getByLabelText(/cancel scheduled message/i)
    fireEvent.click(cancelBtn)

    // Accessible ConfirmationDialog should open
    expect(screen.getByText(/cancel scheduled message\?/i)).toBeInTheDocument()
    expect(
      screen.getByText(/are you sure you want to cancel the message to alice/i)
    ).toBeInTheDocument()

    // Click confirm in the dialog
    const confirmBtn = screen.getByRole('button', { name: 'Cancel message' })
    fireEvent.click(confirmBtn)

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith('/api/scheduled-messages/sched-1')
      expect(notify).toHaveBeenCalledWith('Scheduled message cancelled')
    })
  })

  it('opens retry modal on failed message retry click', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getByText('Failed delivery')).toBeInTheDocument()
    })

    // Click retry button on FAILED message
    const retryBtn = screen.getByLabelText(/retry failed message/i)
    fireEvent.click(retryBtn)

    // Retry dialog should appear
    expect(screen.getByText(/retry failed message/i)).toBeInTheDocument()
    expect(screen.getByText(/send immediately/i)).toBeInTheDocument()
    expect(screen.getByText(/schedule for a new time/i)).toBeInTheDocument()
  })

  it('handles server-side pagination next and previous buttons', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getByText(/page 1 of 2/i)).toBeInTheDocument()
    })

    const nextBtn = screen.getByRole('button', { name: /next page/i })
    expect(nextBtn).toBeEnabled()

    fireEvent.click(nextBtn)

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        '/api/scheduled-messages',
        expect.objectContaining({
          params: expect.objectContaining({ page: 1 })
        })
      )
    })
  })

  it('filters by status when clicking summary card button', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getByText('Meeting tomorrow')).toBeInTheDocument()
    })

    const summaryRegion = screen.getByRole('region', { name: /scheduled message summary/i })
    const upcomingCard = within(summaryRegion).getByRole('button', { name: /upcoming/i })
    fireEvent.click(upcomingCard)

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        '/api/scheduled-messages',
        expect.objectContaining({
          params: expect.objectContaining({ status: 'SCHEDULED' })
        })
      )
    })
  })

  it('displays clear search button when query is present and clicking it resets search', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Search by message or recipient…')).toBeInTheDocument()
    })

    const searchInput = screen.getByPlaceholderText('Search by message or recipient…')
    fireEvent.change(searchInput, { target: { value: 'Reminder' } })

    const clearBtn = await screen.findByRole('button', { name: /clear search/i })
    expect(clearBtn).toBeInTheDocument()

    fireEvent.click(clearBtn)
    expect(searchInput.value).toBe('')
  })

  it('renders sent message card with delivered timestamp', async () => {
    const sentSchedule = {
      id: 'sched-sent-1',
      content: 'Happy holidays!',
      status: 'SENT',
      scheduledFor: '2026-11-20T10:00:00Z',
      sentAt: '2026-11-20T10:00:02Z',
      timezone: 'UTC',
      attempts: 1,
      recipient: { displayName: 'Charlie' }
    }

    api.get.mockImplementation(url => {
      if (url.includes('/summary')) {
        return Promise.resolve({ data: mockSummary })
      }
      return Promise.resolve({
        data: {
          content: [sentSchedule],
          page: 0,
          size: 20,
          totalElements: 1,
          totalPages: 1
        }
      })
    })

    renderPage()

    await waitFor(() => {
      expect(screen.getByText('Happy holidays!')).toBeInTheDocument()
      expect(screen.getByText(/delivered/i)).toBeInTheDocument()
    })
  })
})
