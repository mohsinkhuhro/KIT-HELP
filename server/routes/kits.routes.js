import express from 'express'
import {
  addKitContent,
  createKit,
  createTemplate,
  getKitDetail,
  listKits,
  listTemplates,
  removeKitContent,
  updateKit,
  updateTemplate,
} from '../services/kit.service.js'

export function createKitsRouter(db, { requireAuth, requireRole }) {
  const router = express.Router()

  router.use(requireAuth)

  router.get('/templates', (_req, res) => {
    res.json({ ok: true, data: listTemplates(db) })
  })

  router.post('/templates', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const template = createTemplate(db, req.body, req.user, req.ip)
      res.status(201).json({ ok: true, data: template })
    } catch (err) {
      next(err)
    }
  })

  router.put('/templates/:id', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const template = updateTemplate(db, req.params.id, req.body, req.user, req.ip)
      res.json({ ok: true, data: template })
    } catch (err) {
      next(err)
    }
  })

  router.get('/', (req, res) => {
    const kits = listKits(db, {
      search: req.query.search,
      status: req.query.status,
      templateId: req.query.templateId,
      completeness: req.query.completeness,
      includeRetired: req.user.has_staff_privileges ? req.query.includeRetired : false,
    })
    res.json({ ok: true, data: kits })
  })

  router.get('/:id', (req, res, next) => {
    try {
      const kit = getKitDetail(db, req.params.id)
      res.json({ ok: true, data: kit })
    } catch (err) {
      next(err)
    }
  })

  router.post('/', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const kit = createKit(db, req.body, req.user, req.ip)
      res.status(201).json({ ok: true, data: kit })
    } catch (err) {
      next(err)
    }
  })

  router.put('/:id', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const kit = updateKit(db, req.params.id, req.body, req.user, req.ip)
      res.json({ ok: true, data: kit })
    } catch (err) {
      next(err)
    }
  })

  router.post('/:id/contents', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const kit = addKitContent(db, req.params.id, req.body, req.user, req.ip)
      res.json({ ok: true, data: kit })
    } catch (err) {
      next(err)
    }
  })

  router.delete('/:id/contents', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const kit = removeKitContent(db, req.params.id, req.body, req.user, req.ip)
      res.json({ ok: true, data: kit })
    } catch (err) {
      next(err)
    }
  })

  return router
}
