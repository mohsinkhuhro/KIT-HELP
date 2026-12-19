import express from 'express'
import { nextCode, withImmediateTransaction } from '../db/connection.js'
import { recordAudit } from '../services/audit.service.js'
import { hashPassword } from '../utils/crypto.js'
import { AppError, optionalString, requireEmail, requireEnum, requirePassword, requireString } from '../utils/validation.js'

const ROLES = ['Admin', 'Staff', 'Manager', 'Member']
const USER_STATUSES = ['active', 'deactivated']

export function createUsersRouter(db, { requireAuth, requireRole }) {
  const router = express.Router()

  router.use(requireAuth)

  // Directory of active registered users (used for project member assignment & checkout selection)
  router.get('/directory', (_req, res) => {
    const users = db.prepare(`
      SELECT id, user_code, name, role, is_staff_dual
      FROM users
      WHERE status = 'active'
      ORDER BY name ASC
    `).all()
    res.json({ ok: true, data: users })
  })

  // Full user list (Admin and Staff)
  router.get('/', requireRole('Admin', 'Staff'), (req, res) => {
    const statusFilter = req.query.status
    const roleFilter = req.query.role
    const search = req.query.search

    const conditions = []
    const params = []

    if (statusFilter && statusFilter !== 'All') {
      conditions.push('u.status = ?')
      params.push(statusFilter)
    }
    if (roleFilter && roleFilter !== 'All') {
      conditions.push('u.role = ?')
      params.push(roleFilter)
    }
    if (search) {
      conditions.push('(u.name LIKE ? OR u.email LIKE ? OR u.user_code LIKE ?)')
      const like = `%${search.trim()}%`
      params.push(like, like, like)
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const users = db.prepare(`
      SELECT u.id, u.user_code, u.name, u.email, u.phone, u.role, u.is_staff_dual, u.status,
             u.approved_at, u.created_at, u.updated_at,
             app.name AS approved_by_name
      FROM users u
      LEFT JOIN users app ON app.id = u.approved_by
      ${whereClause}
      ORDER BY CASE WHEN u.status = 'pending' THEN 0 WHEN u.status = 'active' THEN 1 ELSE 2 END, u.id DESC
    `).all(...params)

    res.json({
      ok: true,
      data: users.map((u) => ({ ...u, is_staff_dual: Boolean(u.is_staff_dual) })),
    })
  })

  // Create user directly (Admin only)
  router.post('/', requireRole('Admin'), async (req, res, next) => {
    try {
      const name = requireString(req.body.name, 'Name', { min: 2, max: 120 })
      const email = requireEmail(req.body.email)
      const phone = optionalString(req.body.phone, 'Phone', { max: 40 })
      const role = requireEnum(req.body.role || 'Member', 'Role', ROLES)
      const isStaffDual = role === 'Manager' && Boolean(req.body.is_staff_dual) ? 1 : 0
      const password = requirePassword(req.body.password)
      const passwordHash = await hashPassword(password)

      const user = withImmediateTransaction(db, () => {
        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
        if (existing) {
          throw new AppError(409, 'Email is already registered.', 'DUPLICATE_EMAIL')
        }
        const userCode = nextCode(db, 'users', 'user_code', 'USR')
        const result = db.prepare(`
          INSERT INTO users (user_code, name, email, phone, password_hash, role, is_staff_dual, status, approved_by, approved_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, datetime('now'))
        `).run(userCode, name, email, phone, passwordHash, role, isStaffDual, req.user.id)

        recordAudit(db, {
          actor: req.user,
          action: 'USER_CREATED',
          entityType: 'user',
          entityId: userCode,
          authorizingUserId: req.user.id,
          newValues: { name, email, role, is_staff_dual: Boolean(isStaffDual), status: 'active' },
          ipAddress: req.ip,
        })

        return db.prepare('SELECT id, user_code, name, email, phone, role, is_staff_dual, status, created_at FROM users WHERE id = ?').get(
          Number(result.lastInsertRowid)
        )
      })

      res.status(201).json({ ok: true, data: { ...user, is_staff_dual: Boolean(user.is_staff_dual) } })
    } catch (err) {
      next(err)
    }
  })

  // Approve pending user (Admin or Staff)
  router.patch('/:id/approve', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const targetId = Number(req.params.id)
      const updated = withImmediateTransaction(db, () => {
        const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId)
        if (!target) {
          throw new AppError(404, 'User not found.', 'NOT_FOUND')
        }
        if (target.status !== 'pending') {
          throw new AppError(409, `User is already "${target.status}".`, 'INVALID_STATE')
        }

        let assignedRole = target.role
        if (req.body.role && req.user.role === 'Admin') {
          assignedRole = requireEnum(req.body.role, 'Role', ROLES)
        }

        db.prepare(`
          UPDATE users
          SET status = 'active', role = ?, approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now')
          WHERE id = ?
        `).run(assignedRole, req.user.id, target.id)

        recordAudit(db, {
          actor: req.user,
          action: 'USER_APPROVED',
          entityType: 'user',
          entityId: target.user_code,
          authorizingUserId: req.user.id,
          previousValues: { status: target.status, role: target.role },
          newValues: { status: 'active', role: assignedRole },
          ipAddress: req.ip,
        })

        return db.prepare('SELECT id, user_code, name, email, phone, role, is_staff_dual, status FROM users WHERE id = ?').get(target.id)
      })

      res.json({ ok: true, data: { ...updated, is_staff_dual: Boolean(updated.is_staff_dual) } })
    } catch (err) {
      next(err)
    }
  })

  // Assign/change role (Admin only)
  router.patch('/:id/role', requireRole('Admin'), (req, res, next) => {
    try {
      const targetId = Number(req.params.id)
      const newRole = requireEnum(req.body.role, 'Role', ROLES)
      const isStaffDual = newRole === 'Manager' && Boolean(req.body.is_staff_dual) ? 1 : 0

      const updated = withImmediateTransaction(db, () => {
        const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId)
        if (!target) {
          throw new AppError(404, 'User not found.', 'NOT_FOUND')
        }

        if (target.role === 'Admin' && newRole !== 'Admin') {
          const activeAdmins = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'Admin' AND status = 'active'").get().count
          if (activeAdmins <= 1) {
            throw new AppError(409, 'Cannot change the role of the last active Administrator.', 'LAST_ADMIN_PROTECTION')
          }
        }

        db.prepare("UPDATE users SET role = ?, is_staff_dual = ?, updated_at = datetime('now') WHERE id = ?").run(
          newRole,
          isStaffDual,
          target.id
        )

        recordAudit(db, {
          actor: req.user,
          action: 'USER_ROLE_CHANGED',
          entityType: 'user',
          entityId: target.user_code,
          authorizingUserId: req.user.id,
          previousValues: { role: target.role, is_staff_dual: Boolean(target.is_staff_dual) },
          newValues: { role: newRole, is_staff_dual: Boolean(isStaffDual) },
          ipAddress: req.ip,
        })

        return db.prepare('SELECT id, user_code, name, email, phone, role, is_staff_dual, status FROM users WHERE id = ?').get(target.id)
      })

      res.json({ ok: true, data: { ...updated, is_staff_dual: Boolean(updated.is_staff_dual) } })
    } catch (err) {
      next(err)
    }
  })

  // Activate or deactivate user (Admin only)
  router.patch('/:id/status', requireRole('Admin'), (req, res, next) => {
    try {
      const targetId = Number(req.params.id)
      const newStatus = requireEnum(req.body.status, 'Status', USER_STATUSES)

      const updated = withImmediateTransaction(db, () => {
        const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId)
        if (!target) {
          throw new AppError(404, 'User not found.', 'NOT_FOUND')
        }
        if (target.id === req.user.id && newStatus === 'deactivated') {
          throw new AppError(409, 'You cannot deactivate your own account.', 'SELF_DEACTIVATION_BLOCKED')
        }
        if (target.role === 'Admin' && newStatus === 'deactivated') {
          const activeAdmins = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'Admin' AND status = 'active'").get().count
          if (activeAdmins <= 1) {
            throw new AppError(409, 'Cannot deactivate the last active Administrator.', 'LAST_ADMIN_PROTECTION')
          }
        }

        db.prepare("UPDATE users SET status = ?, updated_at = datetime('now') WHERE id = ?").run(newStatus, target.id)
        if (newStatus === 'deactivated') {
          db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id)
        }

        recordAudit(db, {
          actor: req.user,
          action: newStatus === 'active' ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
          entityType: 'user',
          entityId: target.user_code,
          authorizingUserId: req.user.id,
          previousValues: { status: target.status },
          newValues: { status: newStatus },
          ipAddress: req.ip,
        })

        return db.prepare('SELECT id, user_code, name, email, phone, role, is_staff_dual, status FROM users WHERE id = ?').get(target.id)
      })

      res.json({ ok: true, data: { ...updated, is_staff_dual: Boolean(updated.is_staff_dual) } })
    } catch (err) {
      next(err)
    }
  })

  return router
}
