const CACHE_PREFIX = 'lob_offline_v1'
const OWNER_KEY = `${CACHE_PREFIX}:owner`

export function setCacheOwner(userId) {
  try {
    const currentOwner = localStorage.getItem(OWNER_KEY)
    if (currentOwner && currentOwner !== String(userId)) {
      clearAllOfflineCaches()
    }
    localStorage.setItem(OWNER_KEY, String(userId))
  } catch {
    // Ignore storage quota errors
  }
}

export function saveOfflineData(userId, cacheKey, data) {
  if (!userId) return
  try {
    const owner = localStorage.getItem(OWNER_KEY)
    if (owner && owner !== String(userId)) {
      clearAllOfflineCaches()
    }
    localStorage.setItem(OWNER_KEY, String(userId))
    const payload = {
      updatedAt: new Date().toISOString(),
      data,
    }
    localStorage.setItem(`${CACHE_PREFIX}:${userId}:${cacheKey}`, JSON.stringify(payload))
    localStorage.setItem(`${CACHE_PREFIX}:${userId}:last_updated`, payload.updatedAt)
  } catch {
    // Ignore storage errors
  }
}

export function readOfflineData(userId, cacheKey) {
  if (!userId) return null
  try {
    const owner = localStorage.getItem(OWNER_KEY)
    if (owner !== String(userId)) return null
    const raw = localStorage.getItem(`${CACHE_PREFIX}:${userId}:${cacheKey}`)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function getLastCacheUpdatedAt(userId) {
  if (!userId) return null
  try {
    const owner = localStorage.getItem(OWNER_KEY)
    if (owner !== String(userId)) return null
    return localStorage.getItem(`${CACHE_PREFIX}:${userId}:last_updated`)
  } catch {
    return null
  }
}

export function clearAllOfflineCaches() {
  try {
    const keysToRemove = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(CACHE_PREFIX)) {
        keysToRemove.push(k)
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k)
    }
  } catch {
    // Ignore storage errors
  }

  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_USER_CACHE' })
  }
}
