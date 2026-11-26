import { Search, X } from 'lucide-react'

export function ScheduleFilters({
  query,
  onQueryChange,
  status,
  onStatusChange,
  sort,
  onSortChange,
  summary
}) {
  const statuses = [
    { key: 'ALL', label: 'All', count: summary?.total ?? 0 },
    { key: 'SCHEDULED', label: 'Upcoming', count: summary?.scheduled ?? 0 },
    { key: 'PROCESSING', label: 'Processing', count: summary?.processing ?? 0 },
    { key: 'SENT', label: 'Sent', count: summary?.sent ?? 0 },
    { key: 'FAILED', label: 'Failed', count: summary?.failed ?? 0 },
    { key: 'CANCELLED', label: 'Cancelled', count: summary?.cancelled ?? 0 }
  ]

  const handleKeyDown = (e, index) => {
    let nextIndex = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIndex = (index + 1) % statuses.length
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIndex = (index - 1 + statuses.length) % statuses.length
    } else if (e.key === 'Home') {
      nextIndex = 0
    } else if (e.key === 'End') {
      nextIndex = statuses.length - 1
    }

    if (nextIndex !== null) {
      e.preventDefault()
      onStatusChange(statuses[nextIndex].key)
      const buttons = e.currentTarget.parentElement?.querySelectorAll('[role="tab"]')
      if (buttons && buttons[nextIndex]) {
        buttons[nextIndex].focus()
      }
    }
  }

  return (
    <div className="schedule-filters-container">
      <div className="status-pills" role="tablist" aria-label="Filter by schedule status">
        {statuses.map((s, index) => (
          <button
            key={s.key}
            type="button"
            role="tab"
            tabIndex={status === s.key ? 0 : -1}
            aria-selected={status === s.key}
            className={`status-pill ${status === s.key ? 'active' : ''}`}
            onClick={() => onStatusChange(s.key)}
            onKeyDown={e => handleKeyDown(e, index)}
          >
            <span>{s.label}</span>
            <span className="pill-count">{s.count}</span>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div className="search-field">
          <Search size={16} />
          <input
            value={query}
            onChange={e => onQueryChange(e.target.value)}
            placeholder="Search by message or recipient…"
            aria-label="Search scheduled messages"
          />
          {query && (
            <button
              type="button"
              className="clear-search-btn"
              onClick={() => onQueryChange('')}
              aria-label="Clear search"
              title="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </div>
        <label className="filter">
          <span>Sort</span>
          <select
            value={sort}
            onChange={e => onSortChange(e.target.value)}
            aria-label="Sort scheduled messages"
          >
            <option value="scheduledFor,asc">Scheduled time (earliest first)</option>
            <option value="scheduledFor,desc">Scheduled time (latest first)</option>
            <option value="createdAt,desc">Created time (newest first)</option>
            <option value="createdAt,asc">Created time (oldest first)</option>
          </select>
        </label>
      </div>
    </div>
  )
}
