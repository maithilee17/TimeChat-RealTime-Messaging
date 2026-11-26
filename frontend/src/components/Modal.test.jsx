import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { Modal } from './ui'

function ModalTriggerHarness({ onCloseOverride }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button id="open-btn" onClick={() => setOpen(true)}>
        Open Modal
      </button>
      {open && (
        <Modal
          title="Test Dialog"
          onClose={() => {
            setOpen(false)
            onCloseOverride?.()
          }}
        >
          <div>
            <input aria-label="First Field" defaultValue="" />
            <input aria-label="Second Field" defaultValue="" />
            <button id="submit-btn" type="button">
              Save
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

describe('Accessible Modal Component', () => {
  it('renders with accessible role, title, and aria attributes', async () => {
    const handleClose = vi.fn()
    render(
      <Modal title="Accessibility Check" onClose={handleClose}>
        <p>Dialog body content</p>
      </Modal>
    )

    const dialog = screen.getByRole('dialog')
    expect(dialog).toBeInTheDocument()
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('heading', { name: 'Accessibility Check' })).toBeInTheDocument()
    expect(dialog).toHaveAttribute('aria-labelledby', 'dialog-title')
  })

  it('closes when the Escape key is pressed', async () => {
    const handleClose = vi.fn()
    render(
      <Modal title="Escape Test" onClose={handleClose}>
        <input placeholder="Type here" />
      </Modal>
    )

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(handleClose).toHaveBeenCalledTimes(1)
  })

  it('closes when close button is clicked', async () => {
    const handleClose = vi.fn()
    render(
      <Modal title="Click Close Test" onClose={handleClose}>
        <p>Test</p>
      </Modal>
    )

    const closeBtn = screen.getByRole('button', { name: 'Close dialog' })
    await userEvent.click(closeBtn)
    expect(handleClose).toHaveBeenCalledTimes(1)
  })

  it('restores focus to previous active element upon close', async () => {
    render(<ModalTriggerHarness />)

    const triggerBtn = screen.getByRole('button', { name: 'Open Modal' })
    triggerBtn.focus()
    expect(document.activeElement).toBe(triggerBtn)

    // Open modal
    await userEvent.click(triggerBtn)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    // Close via close button
    const closeBtn = screen.getByRole('button', { name: 'Close dialog' })
    await userEvent.click(closeBtn)

    // Verify modal is closed and focus is returned to open-btn
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.activeElement).toBe(triggerBtn)
  })

  it('traps focus inside the dialog when tabbing forward and backward', async () => {
    render(
      <Modal title="Focus Trap Dialog" onClose={() => {}}>
        <div>
          <input aria-label="First Input" />
          <input aria-label="Second Input" />
          <button type="button">Action</button>
        </div>
      </Modal>
    )

    const closeBtn = screen.getByRole('button', { name: 'Close dialog' })
    const actionBtn = screen.getByRole('button', { name: 'Action' })

    // Simulate focus on close button (first focusable)
    closeBtn.focus()
    expect(document.activeElement).toBe(closeBtn)

    // Shift+Tab from first element wraps to last element
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(actionBtn)

    // Tab from last element wraps back to first element
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: false })
    expect(document.activeElement).toBe(closeBtn)
  })
})
