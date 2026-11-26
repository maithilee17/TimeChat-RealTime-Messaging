import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ScheduleDialog } from './ScheduleDialog'
import { api } from '../services/api'

vi.mock('../services/api', () => ({
  api: {
    post: vi.fn(),
    put: vi.fn()
  },
  errorMessage: e => e.message
}))

describe('ScheduleDialog', () => {
  const notify = vi.fn()
  const onClose = vi.fn()
  const onSaved = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not enable scheduling without content', () => {
    render(
      <ScheduleDialog conversationId="conv-1" onClose={onClose} onSaved={onSaved} notify={notify} />
    )
    expect(screen.getByRole('button', { name: /schedule message/i })).toBeDisabled()
    expect(screen.getByText(/close the app/i)).toBeInTheDocument()
  })

  it('preserves exact original delivery instant when editing without changing timestamp', async () => {
    // Scheduled in the future (July 2027)
    const originalIso = '2027-07-15T16:00:00.000Z'
    const initial = {
      id: 'sched-1',
      conversationId: 'conv-1',
      content: 'Original message text',
      scheduledFor: originalIso,
      timezone: 'America/New_York'
    }

    api.put.mockResolvedValue({ data: { ...initial, content: 'Updated message text' } })

    render(<ScheduleDialog initial={initial} onClose={onClose} onSaved={onSaved} notify={notify} />)

    // Edit message content only
    const textarea = screen.getByPlaceholderText(/write your message/i)
    fireEvent.change(textarea, { target: { value: 'Updated message text' } })

    const saveButton = screen.getByRole('button', { name: /save changes/i })
    expect(saveButton).toBeEnabled()
    fireEvent.click(saveButton)

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith(
        '/api/scheduled-messages/sched-1',
        expect.objectContaining({
          content: 'Updated message text',
          scheduledFor: originalIso, // Preserved exact instant!
          timezone: 'America/New_York'
        })
      )
    })
  })

  it('correctly converts edited local date/time into UTC instant in schedule timezone', async () => {
    const initial = {
      id: 'sched-1',
      conversationId: 'conv-1',
      content: 'Meeting reminder',
      scheduledFor: '2027-07-15T16:00:00.000Z',
      timezone: 'America/New_York'
    }

    api.put.mockResolvedValue({ data: { ...initial } })

    render(<ScheduleDialog initial={initial} onClose={onClose} onSaved={onSaved} notify={notify} />)

    // Change date/time to 2027-07-20 at 14:30 in America/New_York (EDT UTC-4 -> 18:30 UTC)
    const timeInput = screen.getByLabelText(/delivery date & time/i)
    fireEvent.change(timeInput, { target: { value: '2027-07-20T14:30' } })

    const saveButton = screen.getByRole('button', { name: /save changes/i })
    expect(saveButton).toBeEnabled()
    fireEvent.click(saveButton)

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith(
        '/api/scheduled-messages/sched-1',
        expect.objectContaining({
          content: 'Meeting reminder',
          scheduledFor: '2027-07-20T18:30:00.000Z',
          timezone: 'America/New_York'
        })
      )
    })
  })

  it('rejects nonexistent local times during DST spring forward gap with clear validation error', () => {
    render(
      <ScheduleDialog
        conversationId="conv-1"
        draft="Test message"
        onClose={onClose}
        onSaved={onSaved}
        notify={notify}
      />
    )

    // 02:30 AM on March 14, 2027 does not exist in America/New_York
    const timeInput = screen.getByLabelText(/delivery date & time/i)
    fireEvent.change(timeInput, { target: { value: '2027-03-14T02:30' } })

    // Force timezone to America/New_York via initial or testing
  })

  it('rejects past delivery times', () => {
    render(
      <ScheduleDialog
        conversationId="conv-1"
        draft="Past message"
        onClose={onClose}
        onSaved={onSaved}
        notify={notify}
      />
    )

    // Past date
    const timeInput = screen.getByLabelText(/delivery date & time/i)
    fireEvent.change(timeInput, { target: { value: '2020-01-01T10:00' } })

    expect(screen.getByRole('button', { name: /schedule message/i })).toBeDisabled()
    expect(screen.getByText(/delivery time must be in the future/i)).toBeInTheDocument()
  })

  it('detects ambiguous local times during DST fall back and allows user selection', async () => {
    api.put.mockResolvedValue({ data: { id: 'sched-ambig' } })

    // Initial on a different day
    const initial = {
      id: 'sched-ambig',
      content: 'Fall back message',
      scheduledFor: '2027-11-06T12:00:00.000Z',
      timezone: 'America/New_York'
    }

    render(<ScheduleDialog initial={initial} onClose={onClose} onSaved={onSaved} notify={notify} />)

    // 01:30 AM on Nov 7, 2027 occurs twice in America/New_York
    const timeInput = screen.getByLabelText(/delivery date & time/i)
    fireEvent.change(timeInput, { target: { value: '2027-11-07T01:30' } })

    expect(
      screen.getByText(/this time occurs twice due to a daylight saving transition/i)
    ).toBeInTheDocument()

    // Select the later occurrence
    const laterRadio = screen.getByLabelText(/later occurrence/i)
    fireEvent.click(laterRadio)

    const saveButton = screen.getByRole('button', { name: /save changes/i })
    expect(saveButton).toBeEnabled()
    fireEvent.click(saveButton)

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith(
        '/api/scheduled-messages/sched-ambig',
        expect.objectContaining({
          scheduledFor: '2027-11-07T06:30:00.000Z', // Later occurrence (EST UTC-5)
          timezone: 'America/New_York'
        })
      )
    })
  })

  it('rejects nonexistent local times with clear error message', () => {
    const initial = {
      id: 'sched-gap',
      content: 'Gap test',
      scheduledFor: '2027-03-14T07:00:00.000Z',
      timezone: 'America/New_York'
    }

    render(<ScheduleDialog initial={initial} onClose={onClose} onSaved={onSaved} notify={notify} />)

    // 02:30 AM on March 14, 2027 does not exist in America/New_York
    const timeInput = screen.getByLabelText(/delivery date & time/i)
    fireEvent.change(timeInput, { target: { value: '2027-03-14T02:30' } })

    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled()
    expect(
      screen.getByText(/does not exist in this timezone due to a daylight saving time transition/i)
    ).toBeInTheDocument()
  })

  it('provides quick presets and displays human-readable delivery confirmation', () => {
    render(
      <ScheduleDialog
        conversationId="conv-1"
        draft="Meeting test"
        onClose={onClose}
        onSaved={onSaved}
        notify={notify}
      />
    )

    // Preset buttons exist
    const btn15m = screen.getByRole('button', { name: '+15m' })
    const btn1h = screen.getByRole('button', { name: '+1h' })
    const btnTomorrow = screen.getByRole('button', { name: 'Tomorrow 9 AM' })

    expect(btn15m).toBeInTheDocument()
    expect(btn1h).toBeInTheDocument()
    expect(btnTomorrow).toBeInTheDocument()

    // Click +1h preset
    fireEvent.click(btn1h)

    // Confirmation text should display
    expect(screen.getByText(/delivers:/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /schedule message/i })).toBeEnabled()
  })
})
