import { useState, useCallback } from 'react'
import {
  CalendarClock,
  Clock3,
  AlertTriangle,
  CheckCircle,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Ban
} from 'lucide-react'
import { useToast } from '../state/ToastContext'
import { EmptyState, ErrorBanner, Spinner } from '../components/ui'
import { ScheduleDialog } from '../components/ScheduleDialog'
import { ConfirmationDialog } from '../components/ConfirmationDialog'
import { RetryScheduleDialog } from '../components/RetryScheduleDialog'
import { ScheduledMessageCard } from '../components/ScheduledMessageCard'
import { ScheduleFilters } from '../components/ScheduleFilters'
import { useScheduledMessages } from '../hooks/useScheduledMessages'
import { useScheduleSummary } from '../hooks/useScheduleSummary'
import { useChatSocket } from '../hooks/useChatSocket'

export function ScheduledPage() {
  const notify = useToast()

  // Summary hook
  const { summary, reloadSummary } = useScheduleSummary()

  // Paginated messages hook
  const {
    items,
    page,
    totalPages,
    totalElements,
    loading,
    error,
    status,
    query,
    sort,
    setQuery,
    setStatus,
    setSort,
    setPage,
    loadMessages,
    cancelMessage,
    retryMessage,
    handleScheduleEvent
  } = useScheduledMessages({
    notify,
    onSummaryChange: reloadSummary
  })

  // Live WebSocket sync for schedule events
  useChatSocket({
    onInboxEvent: event => {
      if (event && event.type && event.type.startsWith('SCHEDULE_')) {
        handleScheduleEvent(event)
        reloadSummary()
      }
    }
  })

  // Dialog states
  const [editingItem, setEditingItem] = useState(null)
  const [retryingItem, setRetryingItem] = useState(null)
  const [cancellingItem, setCancellingItem] = useState(null)

  const handleConfirmCancel = useCallback(async () => {
    if (!cancellingItem) return
    const target = cancellingItem
    setCancellingItem(null)
    await cancelMessage(target)
  }, [cancellingItem, cancelMessage])

  return (
    <div className="page scheduled-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">MESSAGE QUEUE</p>
          <h1>Scheduled</h1>
          <p>Everything you’ve planned, with delivery status you can trust.</p>
        </div>
      </header>

      {/* Summary Dashboard Cards */}
      <section className="summary-cards-grid" aria-label="Scheduled message summary">
        <button
          type="button"
          className={`stat-card clickable ${status === 'ALL' ? 'active-card' : ''}`}
          onClick={() => setStatus('ALL')}
          aria-pressed={status === 'ALL'}
        >
          <div className="stat-card-label">
            <CalendarClock size={16} /> <span>Total</span>
          </div>
          <strong className="stat-card-value">{summary.total}</strong>
        </button>

        <button
          type="button"
          className={`stat-card clickable ${status === 'SCHEDULED' ? 'active-card' : ''}`}
          onClick={() => setStatus('SCHEDULED')}
          aria-pressed={status === 'SCHEDULED'}
        >
          <div className="stat-card-label" style={{ color: 'var(--color-primary)' }}>
            <Clock3 size={16} /> <span>Upcoming</span>
          </div>
          <strong className="stat-card-value" style={{ color: 'var(--color-primary)' }}>
            {summary.scheduled}
          </strong>
        </button>

        <button
          type="button"
          className={`stat-card clickable ${status === 'PROCESSING' ? 'active-card' : ''}`}
          onClick={() => setStatus('PROCESSING')}
          aria-pressed={status === 'PROCESSING'}
        >
          <div className="stat-card-label" style={{ color: 'var(--status-processing-text)' }}>
            <RotateCw size={16} /> <span>Processing</span>
          </div>
          <strong className="stat-card-value" style={{ color: 'var(--status-processing-text)' }}>
            {summary.processing}
          </strong>
        </button>

        <button
          type="button"
          className={`stat-card clickable ${status === 'SENT' ? 'active-card' : ''}`}
          onClick={() => setStatus('SENT')}
          aria-pressed={status === 'SENT'}
        >
          <div className="stat-card-label" style={{ color: 'var(--status-sent-text)' }}>
            <CheckCircle size={16} /> <span>Sent</span>
          </div>
          <strong className="stat-card-value" style={{ color: 'var(--status-sent-text)' }}>
            {summary.sent}
          </strong>
        </button>

        <button
          type="button"
          className={`stat-card clickable ${status === 'FAILED' ? 'active-card' : ''}`}
          onClick={() => setStatus('FAILED')}
          aria-pressed={status === 'FAILED'}
        >
          <div className="stat-card-label" style={{ color: 'var(--status-failed-text)' }}>
            <AlertTriangle size={16} /> <span>Failed</span>
          </div>
          <strong className="stat-card-value" style={{ color: 'var(--status-failed-text)' }}>
            {summary.failed}
          </strong>
        </button>

        <button
          type="button"
          className={`stat-card clickable ${status === 'CANCELLED' ? 'active-card' : ''}`}
          onClick={() => setStatus('CANCELLED')}
          aria-pressed={status === 'CANCELLED'}
        >
          <div className="stat-card-label" style={{ color: 'var(--status-cancelled-text)' }}>
            <Ban size={16} /> <span>Cancelled</span>
          </div>
          <strong className="stat-card-value" style={{ color: 'var(--status-cancelled-text)' }}>
            {summary.cancelled}
          </strong>
        </button>
      </section>

      {/* Filter and Search toolbar */}
      <ScheduleFilters
        query={query}
        onQueryChange={setQuery}
        status={status}
        onStatusChange={setStatus}
        sort={sort}
        onSortChange={setSort}
        summary={summary}
      />

      {error && <ErrorBanner onRetry={loadMessages}>{error}</ErrorBanner>}

      {loading ? (
        <div className="page-loading">
          <Spinner />
        </div>
      ) : !items.length ? (
        <EmptyState icon={CalendarClock} title="Nothing scheduled">
          {query || status !== 'ALL'
            ? 'No scheduled messages match your search or filter.'
            : 'Messages you schedule from a conversation will appear here.'}
        </EmptyState>
      ) : (
        <div className="schedule-list">
          {items.map(item => (
            <ScheduledMessageCard
              key={item.id}
              item={item}
              onEdit={setEditingItem}
              onCancel={setCancellingItem}
              onRetry={setRetryingItem}
            />
          ))}

          {/* Server-side Pagination controls */}
          {totalPages > 1 && (
            <footer className="pagination-bar" aria-label="Pagination Navigation">
              <span>
                Page {page + 1} of {totalPages} ({totalElements} total)
              </span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="button secondary"
                  style={{ minHeight: '34px', padding: '0 14px', fontSize: '0.85rem' }}
                  disabled={page <= 0}
                  onClick={() => setPage(page - 1)}
                  aria-label="Previous page"
                >
                  <ChevronLeft size={16} /> Previous
                </button>
                <button
                  type="button"
                  className="button secondary"
                  style={{ minHeight: '34px', padding: '0 14px', fontSize: '0.85rem' }}
                  disabled={page >= totalPages - 1}
                  onClick={() => setPage(page + 1)}
                  aria-label="Next page"
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>
            </footer>
          )}
        </div>
      )}

      {/* Edit Dialog */}
      {editingItem && (
        <ScheduleDialog
          initial={editingItem}
          onClose={() => setEditingItem(null)}
          notify={notify}
          onSaved={() => {
            setEditingItem(null)
            loadMessages()
            reloadSummary()
          }}
        />
      )}

      {/* Cancel Confirmation Dialog */}
      <ConfirmationDialog
        open={Boolean(cancellingItem)}
        title="Cancel scheduled message?"
        message={`Are you sure you want to cancel the message to ${cancellingItem?.recipient?.displayName}? This action cannot be undone.`}
        confirmText="Cancel message"
        cancelText="Keep message"
        isDanger={true}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancellingItem(null)}
      />

      {/* Manual Retry Dialog */}
      {retryingItem && (
        <RetryScheduleDialog
          item={retryingItem}
          onClose={() => setRetryingItem(null)}
          onRetry={retryMessage}
          notify={notify}
        />
      )}
    </div>
  )
}
