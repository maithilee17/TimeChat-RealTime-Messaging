import { useEffect, useRef } from 'react'
import { LoaderCircle } from 'lucide-react'

export const Spinner = ({ size = 'md', className = '' }) => (
  <LoaderCircle className={`spinner ${size} ${className}`} aria-label="Loading" />
)

export function Avatar({ name, size = 'md' }) {
  const initials = (name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map(x => x[0])
    .join('')
    .toUpperCase()
  return (
    <span className={`avatar ${size}`} aria-hidden="true">
      {initials}
    </span>
  )
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="empty-state">
      {Icon && (
        <span className="empty-icon" aria-hidden="true">
          <Icon />
        </span>
      )}
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  )
}

export function ErrorBanner({ children, onRetry }) {
  return (
    <div className="error-banner" role="alert">
      <span>{children}</span>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

export function Modal({ title, children, onClose, labelledBy = 'dialog-title' }) {
  const modalRef = useRef(null)
  const previousActiveElement = useRef(null)

  // 1. Capture currently focused element before opening and restore focus upon unmount
  useEffect(() => {
    previousActiveElement.current = document.activeElement
    return () => {
      if (
        previousActiveElement.current &&
        typeof previousActiveElement.current.focus === 'function'
      ) {
        previousActiveElement.current.focus()
      }
    }
  }, [])

  // 2. Initial focus management
  useEffect(() => {
    if (!modalRef.current) return
    const autoFocusEl = modalRef.current.querySelector('[autofocus]')
    if (autoFocusEl) {
      autoFocusEl.focus()
      return
    }
    const focusable = modalRef.current.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
    if (focusable.length > 0) {
      const firstInput = modalRef.current.querySelector(
        'input:not([disabled]), textarea:not([disabled])'
      )
      if (firstInput) {
        firstInput.focus()
      } else {
        focusable[0].focus()
      }
    }
  }, [])

  // 3. Escape key and Tab focus trap
  useEffect(() => {
    const handleKeyDown = e => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose?.()
        return
      }

      if (e.key === 'Tab') {
        if (!modalRef.current) return
        const focusables = Array.from(
          modalRef.current.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter(el => {
          if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return false
          if (typeof window !== 'undefined' && window.getComputedStyle) {
            const style = window.getComputedStyle(el)
            if (style.display === 'none' || style.visibility === 'hidden') return false
          }
          return true
        })

        if (focusables.length === 0) return

        const first = focusables[0]
        const last = focusables[focusables.length - 1]

        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !modalRef.current.contains(document.activeElement)
          ) {
            e.preventDefault()
            last.focus()
          }
        } else {
          if (
            document.activeElement === last ||
            !modalRef.current.contains(document.activeElement)
          ) {
            e.preventDefault()
            first.focus()
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={e => e.target === e.currentTarget && onClose?.()}
    >
      <section
        ref={modalRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
      >
        <header>
          <h2 id={labelledBy}>{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            ×
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}
