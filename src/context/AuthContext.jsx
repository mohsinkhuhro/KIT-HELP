import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { apiRequest, registerApiHandlers } from '../api/client'
import { clearAllOfflineCaches, readOfflineData, saveOfflineData, setCacheOwner } from '../utils/offlineCache'
import { useNetwork } from './NetworkContext'
import { useToast } from './ToastContext'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [inactivityMinutes, setInactivityMinutes] = useState(30)
  const { reportConnectivity, refreshLastUpdated, reconnectCount, isOnline } = useNetwork()
  const toast = useToast()
  const inactivityTimerRef = useRef(null)
  const activeUserIdRef = useRef(null)
  const handledReconnect = useRef(reconnectCount)

  const warmOfflineCache = useCallback(async (activeUser) => {
    if (!activeUser?.id || !navigator.onLine) return
    const targetUserId = activeUser.id
    setCacheOwner(targetUserId)
    try {
      const [inv, kits, projects, dash, assigns] = await Promise.allSettled([
        apiRequest('/api/inventory?limit=200'),
        apiRequest('/api/kits'),
        apiRequest('/api/projects?status=All'),
        apiRequest('/api/dashboard'),
        apiRequest('/api/transactions/assignments?status=All'),
      ])
      // Guard against logout or user switch completing while requests were in flight
      if (activeUserIdRef.current !== targetUserId) return
      if (inv.status === 'fulfilled') saveOfflineData(targetUserId, 'inventory', inv.value.data)
      if (kits.status === 'fulfilled') saveOfflineData(targetUserId, 'kits', kits.value.data)
      if (projects.status === 'fulfilled') saveOfflineData(targetUserId, 'projects', projects.value.data)
      if (dash.status === 'fulfilled') saveOfflineData(targetUserId, 'dashboard', dash.value.data)
      if (assigns.status === 'fulfilled') saveOfflineData(targetUserId, 'assignments', assigns.value.data)
      saveOfflineData(targetUserId, 'user_profile', activeUser)
      refreshLastUpdated(targetUserId)
    } catch {
      // Non-fatal background cache warm-up
    }
  }, [refreshLastUpdated])

  const logout = useCallback(async (reasonMessage = null) => {
    activeUserIdRef.current = null
    clearAllOfflineCaches()
    try {
      localStorage.removeItem('lob_last_user_id')
    } catch {
      // Ignore
    }
    setUser(null)
    refreshLastUpdated(null)
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' })
    } catch {
      // Even if offline, clear local auth & cached data cleanly
    }
    clearAllOfflineCaches()
    if (reasonMessage) {
      toast.info(reasonMessage)
    }
  }, [refreshLastUpdated, toast])

  useEffect(() => {
    registerApiHandlers({
      onUnauthorized: (code, message) => {
        activeUserIdRef.current = null
        clearAllOfflineCaches()
        setUser(null)
        if (code === 'SESSION_EXPIRED') {
          toast.error(message || 'Session expired due to inactivity. Please sign in again.')
        }
      },
      onNetworkStatusChange: reportConnectivity,
    })
  }, [reportConnectivity, toast])

  const loadSession = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiRequest('/api/auth/me')
      const me = res.data.user
      activeUserIdRef.current = me.id
      setUser(me)
      setInactivityMinutes(res.data.session_inactivity_minutes || 30)
      try {
        localStorage.setItem('lob_last_user_id', String(me.id))
      } catch {
        // Ignore
      }
      setCacheOwner(me.id)
      saveOfflineData(me.id, 'user_profile', me)
      refreshLastUpdated(me.id)
      warmOfflineCache(me)
    } catch (err) {
      if (err.isNetworkError || !navigator.onLine) {
        // Allow offline viewing ONLY for the authenticated user currently cached on this device
        let cachedUserId = null
        try {
          cachedUserId = localStorage.getItem('lob_last_user_id')
        } catch {
          cachedUserId = null
        }
        const cachedProfile = cachedUserId ? readOfflineData(cachedUserId, 'user_profile') : null
        if (cachedProfile?.data) {
          activeUserIdRef.current = cachedProfile.data.id
          setUser(cachedProfile.data)
          refreshLastUpdated(cachedUserId)
        } else {
          activeUserIdRef.current = null
          setUser(null)
        }
      } else {
        activeUserIdRef.current = null
        clearAllOfflineCaches()
        setUser(null)
      }
    } finally {
      setLoading(false)
    }
  }, [refreshLastUpdated, warmOfflineCache])

  useEffect(() => {
    loadSession()
  }, [loadSession])

  // Refresh user & cache automatically when reconnecting
  useEffect(() => {
    // Notifications and profile updates can re-render this effect for the same event.
    if (handledReconnect.current === reconnectCount) return
    handledReconnect.current = reconnectCount
    if (isOnline && user && activeUserIdRef.current === user.id) {
      toast.success('Connection restored. Refreshing latest data...')
      warmOfflineCache(user)
    }
  }, [reconnectCount, isOnline, user, warmOfflineCache, toast])

  // Client-side inactivity auto-logout matching server configuration
  useEffect(() => {
    if (!user) return undefined

    const resetTimer = () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current)
      inactivityTimerRef.current = setTimeout(() => {
        if (navigator.onLine) {
          logout('Signed out due to inactivity.')
        }
      }, inactivityMinutes * 60 * 1000)
    }

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll']
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }))
    resetTimer()

    return () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current)
      events.forEach((ev) => window.removeEventListener(ev, resetTimer))
    }
  }, [user, inactivityMinutes, logout])

  const login = useCallback(async (email, password) => {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    const loggedUser = res.data.user
    activeUserIdRef.current = loggedUser.id
    setUser(loggedUser)
    setInactivityMinutes(res.data.session_inactivity_minutes || 30)
    try {
      localStorage.setItem('lob_last_user_id', String(loggedUser.id))
    } catch {
      // Ignore
    }
    setCacheOwner(loggedUser.id)
    warmOfflineCache(loggedUser)
    return loggedUser
  }, [warmOfflineCache])

  const refreshUser = useCallback(async () => {
    const res = await apiRequest('/api/auth/me')
    setUser(res.data.user)
    return res.data.user
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        inactivityMinutes,
        login,
        logout,
        refreshUser,
        warmOfflineCache,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
