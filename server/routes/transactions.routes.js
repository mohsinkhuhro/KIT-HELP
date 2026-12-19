import express from 'express'
import {
  checkinResource,
  checkoutResource,
  listAssignments,
  listTransactions,
} from '../services/transaction.service.js'

export function createTransactionsRouter(db, { requireAuth, requireRole }) {
  const router = express.Router()

  router.use(requireAuth)

  router.get('/assignments', (req, res) => {
    const data = listAssignments(db, {
      status: req.query.status,
      projectId: req.query.projectId,
      search: req.query.search,
    })
    res.json({ ok: true, data })
  })

  router.get('/', requireRole('Admin', 'Staff', 'Manager'), (req, res) => {
    const data = listTransactions(db, req.query.limit)
    res.json({ ok: true, data })
  })

  router.post('/checkout', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const result = checkoutResource(db, req.body, req.user, req.ip)
      res.status(201).json({ ok: true, data: result })
    } catch (err) {
      next(err)
    }
  })

  router.post('/checkin', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const result = checkinResource(db, req.body, req.user, req.ip)
      res.status(201).json({ ok: true, data: result })
    } catch (err) {
      next(err)
    }
  })

  return router
}
