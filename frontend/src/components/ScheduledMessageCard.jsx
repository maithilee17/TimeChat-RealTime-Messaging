import { CalendarClock, Pencil, Trash2, RotateCw, AlertTriangle, Clock, Check } from 'lucide-react'
import { Avatar } from './ui'

export function ScheduledMessageCard({ item, onEdit, onCancel, onRetry }) {
  const formattedDelivery = (() => {
    try {
      return new Intl.DateTimeFormat([], {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: item.timezone
      }).format(new Date(item.scheduledFor))
    } catch {
      return new Date(item.scheduledFor).toLocaleString()
    }
  })()

  const formattedSentAt = item.sentAt
    ? (() => {
        try {
          return new Intl.DateTimeFormat([], {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: item.timezone
          }).format(new Date(item.sentAt))
        } catch {
          return new Date(item.sentAt).toLocaleString()
        }
      })()
    : null

  return (
    <article className="schedule-card" key={item.id}>
      <Avatar name={item.recipient?.displayName} />
      <div className="schedule-content">
        <div className="schedule-header-row">
          <strong title={item.recipient?.displayName}>{item.recipient?.displayName}</strong>
          <span className={`status ${item.status?.toLowerCase()}`}>{item.status}</span>
        </div>
        <p className="schedule-body">{item.content}</p>
        <div className="schedule-meta">
          <small>
            <CalendarClock size={13} aria-hidden="true" />
            <span>
              {formattedDelivery} · {item.timezone}
            </span>
          </small>
          {formattedSentAt && (
            <small style={{ color: 'var(--status-sent-text)' }}>
              <Check size={13} aria-hidden="true" />
              <span>Delivered {formattedSentAt}</span>
            </small>
          )}
          {item.attempts > 0 && item.status !== 'SENT' && <small>Attempts: {item.attempts}</small>}
          {item.status === 'PROCESSING' && (
            <small style={{ color: 'var(--status-processing-text)' }}>
              <Clock size={12} aria-hidden="true" />
              <span>Claimed by delivery worker</span>
            </small>
          )}
        </div>
        {item.failureReason && (
          <div className="failure-banner" role="alert">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{item.failureReason}</span>
          </div>
        )}
      </div>
      <div className="row-actions">
        {item.status === 'SCHEDULED' && (
          <>
            <button
              className="icon-button"
              onClick={() => onEdit(item)}
              aria-label="Edit scheduled message"
              title="Edit scheduled message"
            >
              <Pencil size={15} />
            </button>
            <button
              className="icon-button danger"
              onClick={() => onCancel(item)}
              aria-label="Cancel scheduled message"
              title="Cancel scheduled message"
            >
              <Trash2 size={15} />
            </button>
          </>
        )}
        {item.status === 'FAILED' && (
          <>
            <button
              className="icon-button primary"
              onClick={() => onRetry(item)}
              aria-label="Retry failed message"
              title="Retry failed message"
            >
              <RotateCw size={15} />
            </button>
            <button
              className="icon-button danger"
              onClick={() => onCancel(item)}
              aria-label="Dismiss failed message"
              title="Dismiss failed message"
            >
              <Trash2 size={15} />
            </button>
          </>
        )}
      </div>
    </article>
  )
}
