import { sha256 } from '../utils/crypto.js'
import { AppError } from '../utils/validation.js'

export const SESSION_COOKIE_NAME = 'lob_session'

export function hasStaffPrivileges(user) {
  if (!user) return false
  return user.role === 'Admin' || user.role === 'Staff' || (user.role === 'Manager' && Boolean(user.is_staff_dual))
}

export function getInactivityTimeoutMinutes(db, fallbackMinutes = 30) {
  const row = db.prepare("SELECT value FROM app_settings WHERE key = 'session_inactivity_minutes'").get()
  const parsed = row ? Number.parseInt(row.value, 10) : fallbackMinutes
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackMinutes
}

export function createAuthMiddleware(db, config) {
  function requireAuth(req, res, next) {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME]
    if (!rawToken || typeof rawToken !== 'string') {
      return next(new AppError(401, 'Authentication required. Please sign in.', 'UNAUTHORIZED'))
    }

    const tokenHash = sha256(rawToken)
    const session = db.prepare(`
      SELECT
        s.id AS session_id,
        s.last_activity_at,
        s.expires_at,
        u.id,
        u.user_code,
        u.name,
        u.email,
        u.phone,
        u.role,
        u.is_staff_dual,
        u.status,
        u.created_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.id = ?
    `).get(tokenHash)

    if (!session) {
      res.clearCookie(SESSION_COOKIE_NAME, { path: '/' })
      return next(new AppError(401, 'Session is invalid or has ended. Please sign in again.', 'UNAUTHORIZED'))
    }

    const nowMs = Date.now()
    const inactivityMinutes = getInactivityTimeoutMinutes(db, config.sessionInactivityMinutes)
    const lastActivityMs = Date.parse(session.last_activity_at.replace(' ', 'T') + (session.last_activity_at.endsWith('Z') ? '' : 'Z'))
    const expiresMs = Date.parse(session.expires_at.replace(' ', 'T') + (session.expires_at.endsWith('Z') ? '' : 'Z'))

    if (Number.isNaN(lastActivityMs) || Number.isNaN(expiresMs) || nowMs > expiresMs || (nowMs - lastActivityMs) > inactivityMinutes * 60 * 1000) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(tokenHash)
      res.clearCookie(SESSION_COOKIE_NAME, { path: '/' })
      return next(new AppError(401, 'Your session expired due to inactivity. Please sign in again.', 'SESSION_EXPIRED'))
    }

    if (session.status !== 'active') {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(tokenHash)
      res.clearCookie(SESSION_COOKIE_NAME, { path: '/' })
      const msg = session.status === 'pending'
        ? 'Your account is pending approval by an administrator or staff member.'
        : 'Your account has been deactivated. Contact an administrator.'
      return next(new AppError(403, msg, 'ACCOUNT_INACTIVE'))
    }

    const nowIso = new Date(nowMs).toISOString()
    const newExpiresIso = new Date(nowMs + Math.max(inactivityMinutes, 60) * 60 * 1000).toISOString()
    db.prepare('UPDATE sessions SET last_activity_at = ?, expires_at = ? WHERE id = ?').run(
      nowIso,
      newExpiresIso,
      tokenHash
    )

    req.user = {
      id: session.id,
      user_code: session.user_code,
      name: session.name,
      email: session.email,
      phone: session.phone,
      role: session.role,
      is_staff_dual: Boolean(session.is_staff_dual),
      has_staff_privileges: hasStaffPrivileges(session),
      status: session.status,
      created_at: session.created_at,
    }
    req.sessionId = tokenHash
    next()
  }

  function requireRole(...allowedRoles) {
    return (req, _res, next) => {
      if (!req.user) {
        return next(new AppError(401, 'Authentication required.', 'UNAUTHORIZED'))
      }
      if (allowedRoles.includes(req.user.role)) {
        return next()
      }
      if (allowedRoles.includes('Staff') && req.user.has_staff_privileges) {
        return next()
      }
      return next(
        new AppError(403, 'You do not have permission to perform this action.', 'FORBIDDEN')
      )
    }
  }

  return { requireAuth, requireRole }
}
