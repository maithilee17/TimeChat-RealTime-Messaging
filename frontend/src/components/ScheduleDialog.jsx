import { useMemo, useState, useCallback } from 'react'
import { CalendarClock, Globe2, AlertCircle } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { Modal } from './ui'
import { formatToLocalInput, parseLocalInTimezone } from '../utils/timezone'

export function ScheduleDialog({ conversationId, initial, draft = '', onClose, onSaved, notify }) {
  const zone = initial?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone

  const initialLocal = useMemo(() => {
    if (initial?.scheduledFor) {
      return formatToLocalInput(initial.scheduledFor, zone)
    }
    return formatToLocalInput(Date.now() + 3600000, zone)
  }, [initial, zone])

  const [content, setContent] = useState(initial?.content || draft)
  const [when, setWhen] = useState(initialLocal)
  const [ambiguousChoice, setAmbiguousChoice] = useState(0)
  const [saving, setSaving] = useState(false)

  // Presets (+15m, +1h, Tomorrow 9 AM)
  const applyPreset = useCallback(
    preset => {
      let targetMs
      if (preset === '15m') {
        targetMs = Date.now() + 15 * 60 * 1000
      } else if (preset === '1h') {
        targetMs = Date.now() + 60 * 60 * 1000
      } else if (preset === 'tomorrow9') {
        const nowTarget = new Date(Date.now() + 24 * 3600 * 1000)
        const currentLocal = formatToLocalInput(nowTarget, zone)
        const [datePart] = currentLocal.split('T')
        setWhen(`${datePart}T09:00`)
        return
      }
      if (targetMs) {
        setWhen(formatToLocalInput(targetMs, zone))
      }
    },
    [zone]
  )

  // Evaluate timezone parsing and validation
  const validation = useMemo(() => {
    if (!content.trim()) {
      return { valid: false, error: null }
    }
    if (!when) {
      return { valid: false, error: 'Please select a delivery date and time.' }
    }

    // If editing and the user didn't change the date/time string, preserve the exact original instant
    if (initial && when === initialLocal) {
      const originalMs = new Date(initial.scheduledFor).getTime()
      if (originalMs <= Date.now() + 2000) {
        return { valid: false, error: 'Scheduled time has already passed.' }
      }
      return {
        valid: true,
        iso: initial.scheduledFor,
        ambiguous: false,
        error: null
      }
    }

    const parsed = parseLocalInTimezone(when, zone, ambiguousChoice)
    if (!parsed.valid) {
      return { valid: false, error: parsed.message }
    }

    if (parsed.utcMs <= Date.now() + 2000) {
      return { valid: false, error: 'Delivery time must be in the future.' }
    }

    return {
      valid: true,
      iso: parsed.iso,
      ambiguous: parsed.ambiguous,
      candidates: parsed.candidates,
      error: null
    }
  }, [content, when, zone, initial, initialLocal, ambiguousChoice])

  const humanReadableConfirmation = useMemo(() => {
    if (!validation.valid || !validation.iso) return null
    try {
      return new Intl.DateTimeFormat([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        timeZone: zone,
        timeZoneName: 'short'
      }).format(new Date(validation.iso))
    } catch {
      return null
    }
  }, [validation.valid, validation.iso, zone])

  async function save(e) {
    e.preventDefault()
    if (!validation.valid || saving) return

    setSaving(true)
    const payload = {
      content: content.trim(),
      scheduledFor: validation.iso,
      timezone: zone,
      ...(!initial && { conversationId })
    }

    try {
      const r = initial
        ? await api.put(`/api/scheduled-messages/${initial.id}`, payload)
        : await api.post('/api/scheduled-messages', payload)
      notify(initial ? 'Schedule updated' : 'Message scheduled')
      onSaved(r.data)
    } catch (err) {
      notify(errorMessage(err), 'error')
      setSaving(false)
    }
  }

  const minLocal = useMemo(() => formatToLocalInput(Date.now() + 60000, zone), [zone])

  return (
    <Modal title={initial ? 'Edit scheduled message' : 'Schedule a message'} onClose={onClose}>
      <form className="schedule-form" onSubmit={save}>
        <div className="schedule-callout">
          <CalendarClock />
          <div>
            <strong>Send it at exactly the right moment.</strong>
            <span>TimeChat stores this securely on the server, so you can close the app.</span>
          </div>
        </div>

        <label>
          Message
          <textarea
            autoFocus
            rows="4"
            maxLength="4000"
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder="Write your message…"
          />
          <small>{content.length}/4000</small>
        </label>

        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '6px'
            }}
          >
            <span style={{ fontSize: '0.88rem', fontWeight: '600' }}>Delivery date & time</span>
            <div className="schedule-presets">
              <button
                type="button"
                className="preset-btn"
                onClick={() => applyPreset('15m')}
                title="In 15 minutes"
              >
                +15m
              </button>
              <button
                type="button"
                className="preset-btn"
                onClick={() => applyPreset('1h')}
                title="In 1 hour"
              >
                +1h
              </button>
              <button
                type="button"
                className="preset-btn"
                onClick={() => applyPreset('tomorrow9')}
                title="Tomorrow at 9:00 AM"
              >
                Tomorrow 9 AM
              </button>
            </div>
          </div>
          <label style={{ display: 'block' }}>
            <span style={{ display: 'none' }}>Delivery date & time</span>
            <input
              type="datetime-local"
              aria-label="Delivery date & time"
              value={when}
              min={minLocal}
              onChange={e => setWhen(e.target.value)}
            />
          </label>
          {humanReadableConfirmation && !validation.error && (
            <small className="schedule-confirmation-text">
              Delivers: {humanReadableConfirmation}
            </small>
          )}
        </div>

        {validation.error && (
          <div className="form-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{validation.error}</span>
          </div>
        )}

        {validation.ambiguous && (
          <div className="ambiguous-notice">
            <p>
              This time occurs twice due to a daylight saving transition (fall back). Select which
              occurrence:
            </p>
            <label>
              <input
                type="radio"
                name="ambiguous"
                checked={ambiguousChoice === 0}
                onChange={() => setAmbiguousChoice(0)}
              />
              <span>
                Earlier occurrence ({new Date(validation.candidates[0]).toISOString().slice(11, 16)}{' '}
                UTC)
              </span>
            </label>
            <label>
              <input
                type="radio"
                name="ambiguous"
                checked={ambiguousChoice === 1}
                onChange={() => setAmbiguousChoice(1)}
              />
              <span>
                Later occurrence ({new Date(validation.candidates[1]).toISOString().slice(11, 16)}{' '}
                UTC)
              </span>
            </label>
          </div>
        )}

        <div className="timezone">
          <Globe2 />
          <span>{zone}</span>
        </div>

        <footer className="dialog-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={!validation.valid || saving}>
            {saving ? 'Saving…' : initial ? 'Save changes' : 'Schedule message'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
