import { useState, useCallback, useEffect } from 'react'
import { api, errorMessage } from '../services/api'

export function useScheduledMessages({ notify, onSummaryChange } = {}) {
  const [items, setItems] = useState([])
  const [page, setPage] = useState(0)
  const [size] = useState(20)
  const [totalElements, setTotalElements] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [status, setStatus] = useState('ALL')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [sort, setSort] = useState('scheduledFor,asc')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Debounce search query by 250ms
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(query)
      setPage(0)
    }, 250)
    return () => clearTimeout(handler)
  }, [query])

  // Fetch paginated schedules from backend
  const loadMessages = useCallback(
    async (opts = {}) => {
      const targetPage = opts.page !== undefined ? opts.page : page
      const targetStatus = opts.status !== undefined ? opts.status : status
      const targetQuery = opts.q !== undefined ? opts.q : debouncedQuery
      const targetSort = opts.sort !== undefined ? opts.sort : sort

      setLoading(true)
      setError('')
      try {
        const res = await api.get('/api/scheduled-messages', {
          params: {
            page: targetPage,
            size,
            ...(targetStatus && targetStatus !== 'ALL' && { status: targetStatus }),
            ...(targetQuery && { q: targetQuery }),
            sort: targetSort
          }
        })
        const data = res.data
        setItems(data.content || [])
        setTotalElements(data.totalElements || 0)
        setTotalPages(data.totalPages || 0)
        setPage(data.page || 0)
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setLoading(false)
      }
    },
    [page, size, status, debouncedQuery, sort]
  )

  useEffect(() => {
    loadMessages()
  }, [loadMessages])

  const handleStatusChange = useCallback(newStatus => {
    setStatus(newStatus)
    setPage(0)
  }, [])

  const handleSortChange = useCallback(newSort => {
    setSort(newSort)
    setPage(0)
  }, [])

  const cancelMessage = useCallback(
    async item => {
      try {
        await api.delete(`/api/scheduled-messages/${item.id}`)
        if (notify) notify('Scheduled message cancelled')
        loadMessages()
        if (onSummaryChange) onSummaryChange()
        return true
      } catch (err) {
        if (notify) notify(errorMessage(err), 'error')
        return false
      }
    },
    [notify, loadMessages, onSummaryChange]
  )

  const retryMessage = useCallback(
    async (id, scheduledFor, timezone) => {
      try {
        await api.post(`/api/scheduled-messages/${id}/retry`, {
          scheduledFor: scheduledFor || null,
          timezone: timezone || null
        })
        if (notify) notify('Scheduled message queued for retry')
        loadMessages()
        if (onSummaryChange) onSummaryChange()
        return true
      } catch (err) {
        if (notify) notify(errorMessage(err), 'error')
        throw err
      }
    },
    [notify, loadMessages, onSummaryChange]
  )

  // Real-time schedule event handler
  const handleScheduleEvent = useCallback(
    event => {
      if (!event || !event.schedule) return
      const updated = event.schedule
      setItems(current => {
        const exists = current.some(i => i.id === updated.id)
        if (exists) {
          return current.map(i => (i.id === updated.id ? updated : i))
        }
        return current
      })
      if (onSummaryChange) onSummaryChange()
    },
    [onSummaryChange]
  )

  return {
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
    setStatus: handleStatusChange,
    setSort: handleSortChange,
    setPage,
    loadMessages,
    cancelMessage,
    retryMessage,
    handleScheduleEvent
  }
}
