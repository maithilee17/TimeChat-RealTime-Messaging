import { useState, useMemo } from 'react'
import { RotateCw, Globe2, AlertCircle } from 'lucide-react'
import { Modal } from './ui'
import { formatToLocalInput, parseLocalInTimezone } from '../utils/timezone'

export function RetryScheduleDialog({ item, onClose, onRetry, notify: _notify }) {
  const zone = item?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone
  const [retryMode, setRetryMode] = useState('immediate') // 'immediate' | 'future'
  const [futureTime, setFutureTime] = useState(() => formatToLocalInput(Date.now() + 3600000, zone))
  const [submitting, setSubmitting] = useState(false)

  const validation = useMemo(() => {
    if (retryMode === 'immediate') return { valid: true, iso: null }
    if (!futureTime) return { valid: false, error: 'Please choose a future delivery time.' }
    const parsed = parseLocalInTimezone(futureTime, zone)
    if (!parsed.valid) return { valid: false, error: parsed.message }
    if (parsed.utcMs <= Date.now() + 2000)
      return { valid: false, error: 'Delivery time must be in the future.' }
    return { valid: true, iso: parsed.iso, error: null }
  }, [retryMode, futureTime, zone])

  async function handleRetry(e) {
    e.preventDefault()
    if (!validation.valid || submitting) return
    setSubmitting(true)
    try {
      await onRetry(item.id, retryMode === 'future' ? validation.iso : null, zone)
      onClose()
    } catch {
      setSubmitting(false)
    }
  }

  return (
    <Modal title="Retry failed message" onClose={onClose}>
      <form onSubmit={handleRetry} className="retry-form">
        <div className="retry-summary">
          Message to <strong>{item?.recipient?.displayName}</strong>: &ldquo;{item?.content}&rdquo;
        </div>

        <div className="retry-modes" role="radiogroup" aria-label="Retry delivery mode">
          <label className={`retry-mode-label ${retryMode === 'immediate' ? 'selected' : ''}`}>
            <input
              type="radio"
              name="retryMode"
              value="immediate"
              checked={retryMode === 'immediate'}
              onChange={() => setRetryMode('immediate')}
            />
            <span>Send immediately</span>
          </label>
          <label className={`retry-mode-label ${retryMode === 'future' ? 'selected' : ''}`}>
            <input
              type="radio"
              name="retryMode"
              value="future"
              checked={retryMode === 'future'}
              onChange={() => setRetryMode('future')}
            />
            <span>Schedule for a new time</span>
          </label>
        </div>

        {retryMode === 'future' && (
          <div className="retry-future-picker">
            <label>
              Delivery date & time
              <input
                type="datetime-local"
                value={futureTime}
                onChange={e => setFutureTime(e.target.value)}
                min={formatToLocalInput(Date.now() + 60000, zone)}
                aria-label="Delivery date & time"
              />
            </label>
            {validation.error && (
              <div className="form-error" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{validation.error}</span>
              </div>
            )}
            <div className="timezone">
              <Globe2 size={14} aria-hidden="true" />
              <span>{zone}</span>
            </div>
          </div>
        )}

        <footer className="dialog-actions">
          <button
            type="button"
            className="button secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="button primary"
            disabled={!validation.valid || submitting}
          >
            <RotateCw size={14} aria-hidden="true" />
            <span>{submitting ? 'Retrying…' : 'Retry message'}</span>
          </button>
        </footer>
      </form>
    </Modal>
  )
}
