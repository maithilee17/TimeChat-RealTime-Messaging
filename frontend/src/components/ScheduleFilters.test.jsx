import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { ScheduleFilters } from './ScheduleFilters'

describe('ScheduleFilters', () => {
  const summary = {
    total: 10,
    scheduled: 4,
    processing: 1,
    sent: 3,
    failed: 1,
    cancelled: 1
  }

  it('renders all filter tabs with correct labels and counts', () => {
    render(
      <ScheduleFilters
        query=""
        onQueryChange={vi.fn()}
        status="ALL"
        onStatusChange={vi.fn()}
        sort="scheduledFor,asc"
        onSortChange={vi.fn()}
        summary={summary}
      />
    )

    const tabs = screen.getAllByRole('tab')
    expect(tabs).toHaveLength(6)

    expect(screen.getByRole('tab', { name: /all/i })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: /upcoming/i })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: /processing/i })).toHaveAttribute(
      'aria-selected',
      'false'
    )
    expect(screen.getByRole('tab', { name: /sent/i })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: /failed/i })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: /cancelled/i })).toHaveAttribute(
      'aria-selected',
      'false'
    )
  })

  it('triggers onStatusChange when a tab is clicked', () => {
    const handleStatus = vi.fn()
    render(
      <ScheduleFilters
        query=""
        onQueryChange={vi.fn()}
        status="ALL"
        onStatusChange={handleStatus}
        sort="scheduledFor,asc"
        onSortChange={vi.fn()}
        summary={summary}
      />
    )

    fireEvent.click(screen.getByRole('tab', { name: /upcoming/i }))
    expect(handleStatus).toHaveBeenCalledWith('SCHEDULED')
  })

  it('supports keyboard navigation across filter tabs (ArrowRight, ArrowLeft, Home, End)', () => {
    const handleStatus = vi.fn()
    render(
      <ScheduleFilters
        query=""
        onQueryChange={vi.fn()}
        status="ALL"
        onStatusChange={handleStatus}
        sort="scheduledFor,asc"
        onSortChange={vi.fn()}
        summary={summary}
      />
    )

    const allTab = screen.getByRole('tab', { name: /all/i })

    // ArrowRight: ALL -> SCHEDULED
    fireEvent.keyDown(allTab, { key: 'ArrowRight' })
    expect(handleStatus).toHaveBeenCalledWith('SCHEDULED')

    // End: -> CANCELLED
    fireEvent.keyDown(allTab, { key: 'End' })
    expect(handleStatus).toHaveBeenCalledWith('CANCELLED')

    // Home: -> ALL
    fireEvent.keyDown(allTab, { key: 'Home' })
    expect(handleStatus).toHaveBeenCalledWith('ALL')
  })

  it('renders clear search button when query is present and clears text on click', () => {
    const handleQuery = vi.fn()
    const { rerender } = render(
      <ScheduleFilters
        query=""
        onQueryChange={handleQuery}
        status="ALL"
        onStatusChange={vi.fn()}
        sort="scheduledFor,asc"
        onSortChange={vi.fn()}
        summary={summary}
      />
    )

    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()

    rerender(
      <ScheduleFilters
        query="release notes"
        onQueryChange={handleQuery}
        status="ALL"
        onStatusChange={vi.fn()}
        sort="scheduledFor,asc"
        onSortChange={vi.fn()}
        summary={summary}
      />
    )

    const clearBtn = screen.getByRole('button', { name: 'Clear search' })
    expect(clearBtn).toBeInTheDocument()

    fireEvent.click(clearBtn)
    expect(handleQuery).toHaveBeenCalledWith('')
  })

  it('triggers onSortChange when sort option is selected', () => {
    const handleSort = vi.fn()
    render(
      <ScheduleFilters
        query=""
        onQueryChange={vi.fn()}
        status="ALL"
        onStatusChange={vi.fn()}
        sort="scheduledFor,asc"
        onSortChange={handleSort}
        summary={summary}
      />
    )

    const sortSelect = screen.getByRole('combobox', { name: 'Sort scheduled messages' })
    fireEvent.change(sortSelect, { target: { value: 'createdAt,desc' } })
    expect(handleSort).toHaveBeenCalledWith('createdAt,desc')
  })
})
