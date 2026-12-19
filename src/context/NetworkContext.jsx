import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { getLastCacheUpdatedAt } from '../utils/offlineCache'

const NetworkContext = createContext(null)

export function NetworkProvider({ children }) {
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null)
  const [reconnectCount, setReconnectCount] = useState(0)
  const [installPromptEvent, setInstallPromptEvent] = useState(null)
  const wasOfflineRef = useRef(!isOnline)

  const handleOnline = useCallback(() => {
    setIsOnline(true)
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false
      setReconnectCount((c) => c + 1)
    }
  }, [])

  const handleOffline = useCallback(() => {
    wasOfflineRef.current = true
    setIsOnline(false)
  }, [])

  const reportConnectivity = useCallback((reachable) => {
    if (reachable && navigator.onLine) {
      handleOnline()
    } else if (!reachable) {
      handleOffline()
    }
  }, [handleOnline, handleOffline])

  const refreshLastUpdated = useCallback((userId) => {
    if (!userId) {
      setLastUpdatedAt(null)
      return
    }
    setLastUpdatedAt(getLastCacheUpdatedAt(userId))
  }, [])

  useEffect(() => {
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    const onBeforeInstall = (e) => {
      e.preventDefault()
      setInstallPromptEvent(e)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
    }
  }, [handleOnline, handleOffline])

  const triggerInstall = useCallback(async () => {
    if (!installPromptEvent) return false
    installPromptEvent.prompt()
    const choice = await installPromptEvent.userChoice
    if (choice.outcome === 'accepted') {
      setInstallPromptEvent(null)
      return true
    }
    return false
  }, [installPromptEvent])

  return (
    <NetworkContext.Provider
      value={{
        isOnline,
        lastUpdatedAt,
        setLastUpdatedAt,
        refreshLastUpdated,
        reconnectCount,
        reportConnectivity,
        canInstallPwa: Boolean(installPromptEvent),
        triggerInstall,
      }}
    >
      {children}
    </NetworkContext.Provider>
  )
}

export function useNetwork() {
  const ctx = useContext(NetworkContext)
  if (!ctx) throw new Error('useNetwork must be used within NetworkProvider')
  return ctx
}
