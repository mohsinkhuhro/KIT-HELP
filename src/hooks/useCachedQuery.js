import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useNetwork } from '../context/NetworkContext'
import { readOfflineData, saveOfflineData } from '../utils/offlineCache'

export function useCachedQuery(path, cacheKey, { enabled = true } = {}) {
  const { user } = useAuth()
  const { isOnline, reconnectCount, refreshLastUpdated } = useNetwork()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [usingCache, setUsingCache] = useState(false)

  const fetchData = useCallback(async () => {
    if (!enabled) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      if (!navigator.onLine) {
        const cached = readOfflineData(user?.id, cacheKey)
        if (cached) {
          setData(cached.data)
          setUsingCache(true)
          setLoading(false)
          return
        }
        throw new Error('No internet connection and no saved offline data for this view yet.')
      }

      const res = await apiRequest(path)
      setData(res.data)
      setUsingCache(false)
      if (cacheKey && user?.id && localStorage.getItem('lob_last_user_id') === String(user.id)) {
        saveOfflineData(user.id, cacheKey, res.data)
        refreshLastUpdated(user.id)
      }
    } catch (err) {
      const cached = cacheKey ? readOfflineData(user?.id, cacheKey) : null
      if (cached && (err.isNetworkError || !navigator.onLine)) {
        setData(cached.data)
        setUsingCache(true)
        setError('')
      } else {
        setError(err.message || 'Failed to load data.')
      }
    } finally {
      setLoading(false)
    }
  }, [path, cacheKey, enabled, user?.id, refreshLastUpdated])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  useEffect(() => {
    if (reconnectCount > 0 && isOnline && enabled) {
      fetchData()
    }
  }, [reconnectCount, isOnline, enabled, fetchData])

  return { data, loading, error, usingCache, refetch: fetchData }
}
