import express from 'express'
import { nextCode, withImmediateTransaction } from '../db/connection.js'
import { recordAudit } from '../services/audit.service.js'
import { generateRandomToken, hashPassword, sha256, verifyPassword } from '../utils/crypto.js'
import { AppError, optionalString, requireEmail, requirePassword, requireString } from '../utils/validation.js'
import { getInactivityTimeoutMinutes, SESSION_COOKIE_NAME } from '../middleware/auth.js'

export function createAuthRouter(db, config, { requireAuth, authLimiter }) {
  const router = express.Router()

  router.post('/register', authLimiter, async (req, res, next) => {
    try {
      const name = requireString(req.body.name, 'Full name', { min: 2, max: 120 })
      const email = requireEmail(req.body.email)
      const phone = optionalString(req.body.phone, 'Phone number', { max: 40 })
      const password = requirePassword(req.body.password)

      const passwordHash = await hashPassword(password)

      const created = withImmediateTransaction(db, () => {
        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
        if (existing) {
          throw new AppError(409, 'An account with this email address already exists.', 'DUPLICATE_EMAIL')
        }

        const userCode = nextCode(db, 'users', 'user_code', 'USR')
        const result = db.prepare(`
          INSERT INTO users (user_code, name, email, phone, password_hash, role, status)
          VALUES (?, ?, ?, ?, ?, 'Member', 'pending')
        `).run(userCode, name, email, phone, passwordHash)

        recordAudit(db, {
          actor: { id: Number(result.lastInsertRowid), name, role: 'Member' },
          action: 'USER_REGISTERED',
          entityType: 'user',
          entityId: userCode,
          newValues: { email, role: 'Member', status: 'pending' },
          ipAddress: req.ip,
        })

        return { user_code: userCode, name, email, status: 'pending' }
      })

      res.status(201).json({
        ok: true,
        data: created,
        message: 'Registration submitted. Your account is pending approval by an administrator or staff member.',
      })
    } catch (err) {
      next(err)
    }
  })

  router.post('/login', authLimiter, async (req, res, next) => {
    try {
      const email = requireEmail(req.body.email)
      const password = typeof req.body.password === 'string' ? req.body.password : ''
      if (!password) {
        throw new AppError(400, 'Password is required.', 'VALIDATION_ERROR')
      }

      const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email)
      const valid = user ? await verifyPassword(password, user.password_hash) : false

      if (!user || !valid) {
        throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS')
      }

      if (user.status === 'pending') {
        throw new AppError(
          403,
          'Your account is still pending approval. Please wait for an administrator or staff member to activate it.',
          'ACCOUNT_PENDING'
        )
      }

      if (user.status === 'deactivated') {
        throw new AppError(
          403,
          'Your account has been deactivated. Please contact a system administrator.',
          'ACCOUNT_DEACTIVATED'
        )
      }

      const rawToken = generateRandomToken(32)
      const tokenHash = sha256(rawToken)
      const inactivityMinutes = getInactivityTimeoutMinutes(db, config.sessionInactivityMinutes)
      const nowIso = new Date().toISOString()
      const expiresIso = new Date(Date.now() + Math.max(inactivityMinutes, 60) * 60 * 1000).toISOString()

      db.prepare(`
        INSERT INTO sessions (id, user_id, last_activity_at, expires_at, ip_address, user_agent)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(tokenHash, user.id, nowIso, expiresIso, req.ip || '', req.get('user-agent') || '')

      res.cookie(SESSION_COOKIE_NAME, rawToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.cookieSecure,
        path: '/',
        maxAge: Math.max(inactivityMinutes, 60) * 60 * 1000,
      })

      recordAudit(db, {
        actor: { id: user.id, name: user.name, role: user.role },
        action: 'USER_LOGIN',
        entityType: 'session',
        entityId: user.user_code,
        ipAddress: req.ip,
      })

      res.json({
        ok: true,
        data: {
          user: {
            id: user.id,
            user_code: user.user_code,
            name: user.name,
            email: user.email,
            phone: user.phone,
            role: user.role,
            is_staff_dual: Boolean(user.is_staff_dual),
            has_staff_privileges: user.role === 'Admin' || user.role === 'Staff' || (user.role === 'Manager' && Boolean(user.is_staff_dual)),
            status: user.status,
          },
          session_inactivity_minutes: inactivityMinutes,
        },
      })
    } catch (err) {
      next(err)
    }
  })

  router.post('/logout', (req, res) => {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME]
    if (rawToken && typeof rawToken === 'string') {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(sha256(rawToken))
    }
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' })
    res.json({ ok: true, message: 'Signed out successfully.' })
  })

  router.get('/me', requireAuth, (req, res) => {
    const inactivityMinutes = getInactivityTimeoutMinutes(db, config.sessionInactivityMinutes)
    res.json({
      ok: true,
      data: {
        user: req.user,
        session_inactivity_minutes: inactivityMinutes,
      },
    })
  })

  router.patch('/me', requireAuth, async (req, res, next) => {
    try {
      const name = req.body.name !== undefined ? requireString(req.body.name, 'Full name', { min: 2, max: 120 }) : req.user.name
      const phone = req.body.phone !== undefined ? optionalString(req.body.phone, 'Phone', { max: 40 }) : req.user.phone

      let newPasswordHash = null
      if (req.body.new_password) {
        const currentPassword = typeof req.body.current_password === 'string' ? req.body.current_password : ''
        const userRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id)
        const ok = await verifyPassword(currentPassword, userRow.password_hash)
        if (!ok) {
          throw new AppError(400, 'Current password is incorrect.', 'INVALID_PASSWORD')
        }
        requirePassword(req.body.new_password)
        newPasswordHash = await hashPassword(req.body.new_password)
      }

      withImmediateTransaction(db, () => {
        if (newPasswordHash) {
          db.prepare("UPDATE users SET name = ?, phone = ?, password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
            name, phone, newPasswordHash, req.user.id
          )
        } else {
          db.prepare("UPDATE users SET name = ?, phone = ?, updated_at = datetime('now') WHERE id = ?").run(
            name, phone, req.user.id
          )
        }

        recordAudit(db, {
          actor: req.user,
          action: newPasswordHash ? 'USER_PASSWORD_CHANGED' : 'USER_PROFILE_UPDATED',
          entityType: 'user',
          entityId: req.user.user_code,
          newValues: { name, phone },
          ipAddress: req.ip,
        })
      })

      const updated = db.prepare('SELECT id, user_code, name, email, phone, role, is_staff_dual, status FROM users WHERE id = ?').get(req.user.id)
      res.json({
        ok: true,
        data: {
          ...updated,
          is_staff_dual: Boolean(updated.is_staff_dual),
          has_staff_privileges: updated.role === 'Admin' || updated.role === 'Staff' || (updated.role === 'Manager' && Boolean(updated.is_staff_dual)),
        },
      })
    } catch (err) {
      next(err)
    }
  })

  router.post('/password-reset/request', authLimiter, (req, res, next) => {
    try {
      const email = requireEmail(req.body.email)
      const user = db.prepare("SELECT id, user_code, name, role, status FROM users WHERE email = ? AND status = 'active'").get(email)

      let issuedToken = null
      if (user) {
        issuedToken = generateRandomToken(24)
        const tokenHash = sha256(issuedToken)
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString()
        db.prepare(`
          INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
          VALUES (?, ?, ?)
        `).run(user.id, tokenHash, expiresAt)

        recordAudit(db, {
          actor: { id: user.id, name: user.name, role: user.role },
          action: 'PASSWORD_RESET_REQUESTED',
          entityType: 'user',
          entityId: user.user_code,
          ipAddress: req.ip,
        })

        if (config.nodeEnv === 'development') {
          console.log(`[Password Reset Dev Token] ${email}: ${issuedToken}`)
        }
      }

      // Generic response never leaks whether the account exists
      res.json({
        ok: true,
        message: 'If an active account matches that email, password reset instructions have been generated.',
        ...(config.isTest && issuedToken ? { _test_reset_token: issuedToken } : {}),
      })
    } catch (err) {
      next(err)
    }
  })

  router.post('/password-reset/confirm', authLimiter, async (req, res, next) => {
    try {
      const token = requireString(req.body.token, 'Reset token', { min: 10, max: 200 })
      const newPassword = requirePassword(req.body.new_password)
      const tokenHash = sha256(token)

      const resetRow = db.prepare(`
        SELECT prt.*, u.id AS uid, u.user_code, u.name, u.role
        FROM password_reset_tokens prt
        JOIN users u ON u.id = prt.user_id
        WHERE prt.token_hash = ? AND prt.used_at IS NULL
      `).get(tokenHash)

      if (!resetRow || Date.parse(resetRow.expires_at) < Date.now()) {
        throw new AppError(400, 'Password reset token is invalid or has expired.', 'INVALID_RESET_TOKEN')
      }

      const newHash = await hashPassword(newPassword)
      withImmediateTransaction(db, () => {
        db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(newHash, resetRow.uid)
        db.prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?").run(resetRow.id)
        // Invalidate all active sessions for security
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(resetRow.uid)

        recordAudit(db, {
          actor: { id: resetRow.uid, name: resetRow.name, role: resetRow.role },
          action: 'PASSWORD_RESET_COMPLETED',
          entityType: 'user',
          entityId: resetRow.user_code,
          ipAddress: req.ip,
        })
      })

      res.json({ ok: true, message: 'Your password has been reset. Please sign in with your new password.' })
    } catch (err) {
      next(err)
    }
  })

  return router
}
