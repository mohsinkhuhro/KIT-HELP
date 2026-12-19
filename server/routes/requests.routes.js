import express from 'express'
import {
  cancelRequest,
  createRequest,
  decideRequest,
  getRequestDetail,
  listRequests,
} from '../services/request.service.js'

export function createRequestsRouter(db, { requireAuth, requireRole }) {
  const router = express.Router()

  router.use(requireAuth)

  router.get('/', (req, res) => {
    const data = listRequests(db, req.user, {
      status: req.query.status,
      search: req.query.search,
    })
    res.json({ ok: true, data })
  })

  router.get('/:id', (req, res, next) => {
    try {
      const data = getRequestDetail(db, req.params.id, req.user)
      res.json({ ok: true, data })
    } catch (err) {
      next(err)
    }
  })

  router.post('/', (req, res, next) => {
    try {
      const data = createRequest(db, req.body, req.user, req.ip)
      res.status(201).json({ ok: true, data })
    } catch (err) {
      next(err)
    }
  })

  router.post('/:id/approve', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const data = decideRequest(db, req.params.id, 'Approved', req.body.comment, req.user, req.ip)
      res.json({ ok: true, data })
    } catch (err) {
      next(err)
    }
  })

  router.post('/:id/decline', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const data = decideRequest(db, req.params.id, 'Declined', req.body.comment, req.user, req.ip)
      res.json({ ok: true, data })
    } catch (err) {
      next(err)
    }
  })

  router.post('/:id/cancel', (req, res, next) => {
    try {
      const data = cancelRequest(db, req.params.id, req.user, req.ip)
      res.json({ ok: true, data })
    } catch (err) {
      next(err)
    }
  })

  return router
}
