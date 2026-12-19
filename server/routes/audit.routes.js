import express from 'express'
import { queryAuditLogs } from '../services/audit.service.js'
import { toCsv } from '../services/csv.service.js'
import { AppError } from '../utils/validation.js'

export function createAuditRouter(db, { requireAuth, requireRole }) {
  const router = express.Router()

  router.use(requireAuth)

  router.get('/', requireRole('Admin', 'Manager'), (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1)
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '25', 10) || 25))
    const offset = (page - 1) * limit

    const { rows, total } = queryAuditLogs(db, {
      search: req.query.search,
      actorId: req.query.actorId,
      action: req.query.action,
      entityType: req.query.entityType,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      limit,
      offset,
    })

    const actors = db.prepare('SELECT DISTINCT actor_id, actor_name FROM audit_logs WHERE actor_id IS NOT NULL ORDER BY actor_name ASC').all()
    const actions = db.prepare('SELECT DISTINCT action FROM audit_logs ORDER BY action ASC').all().map((r) => r.action)
    const entityTypes = db.prepare('SELECT DISTINCT entity_type FROM audit_logs ORDER BY entity_type ASC').all().map((r) => r.entity_type)

    res.json({
      ok: true,
      data: {
        rows,
        total,
        page,
        limit,
        actors,
        actions,
        entity_types: entityTypes,
      },
    })
  })

  router.get('/export', requireRole('Admin', 'Manager'), (req, res) => {
    const { rows } = queryAuditLogs(db, {
      search: req.query.search,
      actorId: req.query.actorId,
      action: req.query.action,
      entityType: req.query.entityType,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      limit: 5000,
      offset: 0,
    })

    const flat = rows.map((r) => ({
      id: r.id,
      created_at: r.created_at,
      actor_name: r.actor_name,
      actor_role: r.actor_role,
      action: r.action,
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      quantity: r.quantity ?? '',
      project: r.project_title || '',
      authorizing_user: r.authorizing_user_name || '',
      previous_values: r.previous_values ? JSON.stringify(r.previous_values) : '',
      new_values: r.new_values ? JSON.stringify(r.new_values) : '',
    }))

    const csv = toCsv(
      ['id', 'created_at', 'actor_name', 'actor_role', 'action', 'entity_type', 'entity_id', 'quantity', 'project', 'authorizing_user', 'previous_values', 'new_values'],
      flat
    )
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="learnobots-audit-log.csv"')
    res.send(csv)
  })

  // Explicitly block any modification or deletion attempts even by Admin
  const immutableHandler = (_req, _res, next) => {
    next(new AppError(403, 'Audit log entries are read-only and cannot be modified or deleted.', 'AUDIT_IMMUTABLE'))
  }
  router.put('/:id', immutableHandler)
  router.patch('/:id', immutableHandler)
  router.delete('/:id', immutableHandler)
  router.delete('/', immutableHandler)

  return router
}
