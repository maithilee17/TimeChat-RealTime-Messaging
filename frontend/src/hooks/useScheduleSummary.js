import { useState, useCallback, useEffect } from 'react'
import { api } from '../services/api'

export function useScheduleSummary() {
  const [summary, setSummary] = useState({
    scheduled: 0,
    processing: 0,
    sent: 0,
    failed: 0,
    cancelled: 0,
    total: 0
  })
  const [loading, setLoading] = useState(true)

  const reloadSummary = useCallback(async () => {
    try {
      const res = await api.get('/api/scheduled-messages/summary')
      setSummary(res.data)
    } catch (err) {
      console.warn('Failed to fetch schedule summary', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    reloadSummary()
  }, [reloadSummary])

  return { summary, loadingSummary: loading, reloadSummary }
}
