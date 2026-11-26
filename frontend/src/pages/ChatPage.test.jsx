import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ChatPage } from './ChatPage'
import { api } from '../services/api'
import { useAuth } from '../state/AuthContext'
import { useToast } from '../state/ToastContext'

vi.mock('../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn()
  },
  errorMessage: e => e.message
}))

let mockSocketClient = null
vi.mock('../services/socket', () => ({
  createSocket: ({ onConnect, onDisconnect, onError: _onError }) => {
    mockSocketClient = {
      activate: vi.fn(() => onConnect && onConnect()),
      deactivate: vi.fn(() => onDisconnect && onDisconnect()),
      subscribe: vi.fn(() => ({ unsubscribe: vi.fn() })),
      publish: vi.fn(),
      connected: true
    }
    return mockSocketClient
  }
}))

vi.mock('../state/AuthContext', () => ({
  useAuth: vi.fn()
}))

vi.mock('../state/ToastContext', () => ({
  useToast: vi.fn()
}))

describe('ChatPage Real-time Messaging and Conversation Improvements', () => {
  const currentUser = { id: 'user-1', email: 'alice@example.com', displayName: 'Alice' }
  const partnerUser = { id: 'user-2', email: 'bob@example.com', displayName: 'Bob' }
  const partnerCharlie = { id: 'user-3', email: 'charlie@example.com', displayName: 'Charlie' }

  const mockConversations = [
    {
      id: 'conv-1',
      members: [currentUser, partnerUser],
      createdAt: '2026-11-20T10:00:00Z',
      updatedAt: '2026-11-20T10:00:00Z',
      lastMessage: 'Hello Bob!',
      lastMessageAt: '2026-11-20T10:00:00Z',
      unreadCount: 0
    },
    {
      id: 'conv-2',
      members: [currentUser, partnerCharlie],
      createdAt: '2026-11-20T09:00:00Z',
      updatedAt: '2026-11-20T09:00:00Z',
      lastMessage: 'Hey Charlie!',
      lastMessageAt: '2026-11-20T09:00:00Z',
      unreadCount: 2
    }
  ]

  const mockMessagesConv1 = [
    {
      id: 'msg-1',
      conversationId: 'conv-1',
      sender: partnerUser,
      content: 'Hey Alice',
      sentAt: '2026-11-26T10:01:00Z'
    },
    {
      id: 'msg-2',
      conversationId: 'conv-1',
      sender: currentUser,
      content: 'Hello Bob!',
      sentAt: '2026-11-26T10:02:00Z'
    }
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    useAuth.mockReturnValue({ user: currentUser })
    useToast.mockReturnValue(vi.fn())

    api.get.mockImplementation(url => {
      if (url === '/api/conversations') {
        return Promise.resolve({ data: [...mockConversations] })
      }
      if (url === '/api/conversations/conv-1/messages') {
        return Promise.resolve({
          data: {
            content: [...mockMessagesConv1].reverse(),
            page: 0,
            size: 50,
            totalElements: 2,
            totalPages: 1
          }
        })
      }
      return Promise.reject(new Error('Unknown url: ' + url))
    })

    api.post.mockResolvedValue({ data: {} })
  })

  it('displays conversation partners and unread badge in inbox list', async () => {
    render(
      <MemoryRouter initialEntries={['/chat']}>
        <Routes>
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/chat/:conversationId" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByText('Bob')).toBeInTheDocument()
      expect(screen.getByText('Charlie')).toBeInTheDocument()
    })

    // Charlie's conversation has unreadCount: 2
    expect(screen.getByText('2')).toBeInTheDocument()
  })

  it('opens conversation, renders message history and calls explicit markRead API', async () => {
    render(
      <MemoryRouter initialEntries={['/chat/conv-1']}>
        <Routes>
          <Route path="/chat/:conversationId" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByText('Hey Alice')).toBeInTheDocument()
      expect(screen.getAllByText('Hello Bob!').length).toBeGreaterThan(0)
    })

    // Explicit read API must be called with latest message ID (msg-2)
    expect(api.post).toHaveBeenCalledWith('/api/conversations/conv-1/read', { messageId: 'msg-2' })
  })

  it('renders load older messages button when hasMore is true and prepends older messages', async () => {
    const fullBatch = Array.from({ length: 50 }, (_, i) => ({
      id: `msg-${50 - i}`,
      conversationId: 'conv-1',
      sender: partnerUser,
      content: `Message ${50 - i}`,
      sentAt: `2026-11-26T10:${String(50 - i).padStart(2, '0')}:00Z`
    }))

    api.get.mockImplementation((url, config) => {
      if (url === '/api/conversations') {
        return Promise.resolve({ data: [...mockConversations] })
      }
      if (url === '/api/conversations/conv-1/messages') {
        if (config?.params?.before) {
          return Promise.resolve({
            data: {
              content: [
                {
                  id: 'older-1',
                  conversationId: 'conv-1',
                  sender: partnerUser,
                  content: 'Historical Message 1',
                  sentAt: '2026-11-26T09:00:00Z'
                }
              ]
            }
          })
        }
        return Promise.resolve({
          data: { content: fullBatch, page: 0, size: 50, totalElements: 51, totalPages: 2 }
        })
      }
      return Promise.reject(new Error('Unknown url: ' + url))
    })

    render(
      <MemoryRouter initialEntries={['/chat/conv-1']}>
        <Routes>
          <Route path="/chat/:conversationId" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /load older messages/i })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /load older messages/i }))

    await waitFor(() => {
      expect(screen.getByText('Historical Message 1')).toBeInTheDocument()
    })
  })

  it('sends an outgoing message and updates message feed', async () => {
    api.post.mockImplementation((url, body) => {
      if (url === '/api/conversations/conv-1/messages') {
        return Promise.resolve({
          data: {
            id: 'msg-new',
            conversationId: 'conv-1',
            sender: currentUser,
            content: body.content,
            sentAt: '2026-11-26T10:10:00Z'
          }
        })
      }
      return Promise.resolve({ data: {} })
    })

    render(
      <MemoryRouter initialEntries={['/chat/conv-1']}>
        <Routes>
          <Route path="/chat/:conversationId" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Write a message…')).toBeInTheDocument()
    })

    const textarea = screen.getByPlaceholderText('Write a message…')
    fireEvent.change(textarea, { target: { value: 'Awesome news!' } })
    fireEvent.click(screen.getByRole('button', { name: /send message/i }))

    await waitFor(() => {
      expect(screen.getByText('Awesome news!')).toBeInTheDocument()
    })
  })

  it('submits message via Enter key and ignores Shift+Enter', async () => {
    api.post.mockImplementation((url, body) => {
      if (url === '/api/conversations/conv-1/messages') {
        return Promise.resolve({
          data: {
            id: 'msg-enter',
            conversationId: 'conv-1',
            sender: currentUser,
            content: body.content,
            sentAt: '2026-11-26T10:15:00Z'
          }
        })
      }
      return Promise.resolve({ data: {} })
    })

    render(
      <MemoryRouter initialEntries={['/chat/conv-1']}>
        <Routes>
          <Route path="/chat/:conversationId" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Write a message…')).toBeInTheDocument()
    })

    const textarea = screen.getByPlaceholderText('Write a message…')

    // Shift+Enter does NOT send
    fireEvent.change(textarea, { target: { value: 'Line 1' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true })
    expect(api.post).not.toHaveBeenCalledWith(
      '/api/conversations/conv-1/messages',
      expect.anything()
    )

    // Enter alone sends message
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false })
    await waitFor(() => {
      expect(screen.getByText('Line 1')).toBeInTheDocument()
    })
  })

  it('displays scheduled message origin indicator when sourceScheduledMessageId is present', async () => {
    const scheduledMessage = {
      id: 'msg-sched-origin',
      conversationId: 'conv-1',
      sender: partnerUser,
      content: 'Happy Birthday from scheduler!',
      sentAt: '2026-11-26T10:00:00Z',
      sourceScheduledMessageId: 'sched-123'
    }

    api.get.mockImplementation(url => {
      if (url === '/api/conversations') {
        return Promise.resolve({ data: [...mockConversations] })
      }
      if (url === '/api/conversations/conv-1/messages') {
        return Promise.resolve({
          data: {
            content: [scheduledMessage],
            page: 0,
            size: 50,
            totalElements: 1,
            totalPages: 1
          }
        })
      }
      return Promise.reject(new Error('Unknown url: ' + url))
    })

    render(
      <MemoryRouter initialEntries={['/chat/conv-1']}>
        <Routes>
          <Route path="/chat/:conversationId" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByText('Happy Birthday from scheduler!')).toBeInTheDocument()
      expect(screen.getByLabelText('Scheduled message')).toBeInTheDocument()
    })
  })

  it('filters conversation list by search query and shows empty state when no match', async () => {
    render(
      <MemoryRouter initialEntries={['/chat']}>
        <Routes>
          <Route path="/chat" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByText('Bob')).toBeInTheDocument()
      expect(screen.getByText('Charlie')).toBeInTheDocument()
    })

    const searchInput = screen.getByPlaceholderText('Search conversations')
    fireEvent.change(searchInput, { target: { value: 'NonExistentPerson' } })

    await waitFor(() => {
      expect(screen.queryByText('Bob')).not.toBeInTheDocument()
      expect(screen.queryByText('Charlie')).not.toBeInTheDocument()
      expect(screen.getByText(/No conversations matching "NonExistentPerson"/i)).toBeInTheDocument()
    })
  })
})
