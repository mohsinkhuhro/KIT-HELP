import express from 'express'
import { withImmediateTransaction } from '../db/connection.js'
import { recordAudit } from '../services/audit.service.js'
import { createBackup } from '../services/backup.service.js'
import { requireInt, requireString } from '../utils/validation.js'

export function createSettingsRouter(db, config, { requireAuth, requireRole }) {
  const router = express.Router()

  router.use(requireAuth)

  router.get('/', (_req, res) => {
    const rows = db.prepare('SELECT key, value, updated_at FROM app_settings').all()
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    res.json({ ok: true, data: settings })
  })

  router.put('/', requireRole('Admin'), (req, res, next) => {
    try {
      const orgName = req.body.organization_name !== undefined
        ? requireString(req.body.organization_name, 'Organization name', { min: 2, max: 120 })
        : undefined
      const inactivityMins = req.body.session_inactivity_minutes !== undefined
        ? requireInt(req.body.session_inactivity_minutes, 'Session inactivity minutes', { min: 5, max: 1440 })
        : undefined
      const defaultThreshold = req.body.default_low_stock_threshold !== undefined
        ? requireInt(req.body.default_low_stock_threshold, 'Default low-stock threshold', { min: 0, max: 10000 })
        : undefined
      const allowIncomplete = req.body.allow_incomplete_kit_checkout !== undefined
        ? (req.body.allow_incomplete_kit_checkout === true || req.body.allow_incomplete_kit_checkout === 'true' ? 'true' : 'false')
        : undefined

      withImmediateTransaction(db, () => {
        const prev = Object.fromEntries(db.prepare('SELECT key, value FROM app_settings').all().map((r) => [r.key, r.value]))
        const upsert = db.prepare(`
          INSERT INTO app_settings (key, value, updated_by, updated_at)
          VALUES (?, ?, ?, datetime('now'))
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')
        `)

        if (orgName !== undefined) upsert.run('organization_name', orgName, req.user.id)
        if (inactivityMins !== undefined) upsert.run('session_inactivity_minutes', String(inactivityMins), req.user.id)
        if (defaultThreshold !== undefined) upsert.run('default_low_stock_threshold', String(defaultThreshold), req.user.id)
        if (allowIncomplete !== undefined) upsert.run('allow_incomplete_kit_checkout', allowIncomplete, req.user.id)

        const next = Object.fromEntries(db.prepare('SELECT key, value FROM app_settings').all().map((r) => [r.key, r.value]))
        recordAudit(db, {
          actor: req.user,
          action: 'SETTINGS_UPDATED',
          entityType: 'settings',
          entityId: 'app_settings',
          authorizingUserId: req.user.id,
          previousValues: prev,
          newValues: next,
          ipAddress: req.ip,
        })
      })

      const rows = db.prepare('SELECT key, value, updated_at FROM app_settings').all()
      res.json({ ok: true, data: Object.fromEntries(rows.map((r) => [r.key, r.value])) })
    } catch (err) {
      next(err)
    }
  })

  router.post('/backup', requireRole('Admin'), (req, res, next) => {
    try {
      const file = createBackup(db, config.backupDir, config.backupRetentionDays)
      recordAudit(db, {
        actor: req.user,
        action: 'DATABASE_BACKUP_CREATED',
        entityType: 'system',
        entityId: 'backup',
        authorizingUserId: req.user.id,
        newValues: { file },
        ipAddress: req.ip,
      })
      res.json({ ok: true, message: 'Database backup created successfully.', data: { backup_file: file } })
    } catch (err) {
      next(err)
    }
  })

  return router
}
