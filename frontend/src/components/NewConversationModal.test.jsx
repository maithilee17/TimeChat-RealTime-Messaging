import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { NewConversationModal } from './NewConversationModal'
import { api } from '../services/api'

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn()
  },
  errorMessage: e => e.message
}))

describe('NewConversationModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('searches users with debounce and displays matching users', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        content: [{ id: 'user-bob', displayName: 'Bob Dylan', email: 'bob@example.com' }]
      }
    })

    render(<NewConversationModal onClose={vi.fn()} onCreated={vi.fn()} notify={vi.fn()} />)

    const input = screen.getByPlaceholderText('Search by name or email')
    fireEvent.change(input, { target: { value: 'Bob' } })

    await waitFor(() => {
      expect(screen.getByText('Bob Dylan')).toBeInTheDocument()
      expect(screen.getByText('bob@example.com')).toBeInTheDocument()
    })

    expect(api.get).toHaveBeenCalledWith('/api/users/search', { params: { q: 'Bob' } })
  })

  it('initiates conversation when a user is selected and invokes onCreated callback', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        content: [{ id: 'user-bob', displayName: 'Bob Dylan', email: 'bob@example.com' }]
      }
    })

    const onCreated = vi.fn()
    const returnedConversation = { id: 'conv-new-123', members: [] }
    api.post.mockResolvedValueOnce({ data: returnedConversation })

    render(<NewConversationModal onClose={vi.fn()} onCreated={onCreated} notify={vi.fn()} />)

    await waitFor(() => {
      expect(screen.getByText('Bob Dylan')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByText('Bob Dylan'))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/conversations', { participantId: 'user-bob' })
      expect(onCreated).toHaveBeenCalledWith(returnedConversation)
    })
  })
})
