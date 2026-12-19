export class ApiError extends Error {
  constructor(status, message, code = 'API_ERROR', details = undefined, isNetworkError = false) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
    this.isNetworkError = isNetworkError
  }
}

let onUnauthorizedCallback = null
let onNetworkStatusChangeCallback = null

export function registerApiHandlers({ onUnauthorized, onNetworkStatusChange }) {
  onUnauthorizedCallback = onUnauthorized
  onNetworkStatusChangeCallback = onNetworkStatusChange
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, headers = {}, rawResponse = false } = options

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  const requestHeaders = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(!isFormData && body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...headers,
  }

  let response
  try {
    response = await fetch(path, {
      method,
      credentials: 'include',
      headers: requestHeaders,
      body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
    })
  } catch {
    onNetworkStatusChangeCallback?.(false)
    throw new ApiError(
      0,
      'Unable to reach the server. Check your internet connection.',
      'NETWORK_ERROR',
      undefined,
      true
    )
  }

  if (onNetworkStatusChangeCallback && navigator.onLine) {
    onNetworkStatusChangeCallback(true)
  }

  if (rawResponse) {
    if (!response.ok) {
      let msg = `Request failed (${response.status})`
      try {
        const json = await response.json()
        msg = json?.error?.message || msg
      } catch {
        // Ignore parse error
      }
      throw new ApiError(response.status, msg)
    }
    return response
  }

  let payload = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok) {
    const code = payload?.error?.code || 'HTTP_ERROR'
    const message = payload?.error?.message || `Request failed with status ${response.status}`
    const details = payload?.error?.details ?? payload?.data

    if (response.status === 401 && !path.startsWith('/api/auth/login')) {
      onUnauthorizedCallback?.(code, message)
    }
    throw new ApiError(response.status, message, code, details, false)
  }

  return payload
}
