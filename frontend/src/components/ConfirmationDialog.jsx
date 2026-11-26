import { Modal } from './ui'

export function ConfirmationDialog({
  open,
  title = 'Are you sure?',
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDanger = false,
  loading = false,
  onConfirm,
  onCancel
}) {
  if (!open) return null

  return (
    <Modal title={title} onClose={onCancel}>
      <div className="confirmation-dialog-body">
        <p>{message}</p>
      </div>
      <footer className="dialog-actions">
        <button type="button" className="button secondary" onClick={onCancel} disabled={loading}>
          {cancelText}
        </button>
        <button
          type="button"
          className={`button ${isDanger ? 'danger' : 'primary'}`}
          onClick={onConfirm}
          disabled={loading}
        >
          {loading ? 'Processing…' : confirmText}
        </button>
      </footer>
    </Modal>
  )
}
