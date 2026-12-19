import express from 'express'
import {
  adjustStock,
  archiveItem,
  createItem,
  getItemDetail,
  getUnitDetail,
  listItems,
  resolveQrCode,
  updateItem,
  updateUnit,
} from '../services/inventory.service.js'
import { exportInventoryCsv, importInventoryCsv } from '../services/csv.service.js'
import { requireString } from '../utils/validation.js'

export function createInventoryRouter(db, { requireAuth, requireRole, upload }) {
  const router = express.Router()

  router.use(requireAuth)

  router.get('/', (req, res, next) => {
    try {
      const data = listItems(db, {
        search: req.query.search,
        category: req.query.category,
        status: req.query.status,
        location: req.query.location,
        projectId: req.query.projectId,
        lowStockOnly: req.query.lowStockOnly,
        includeArchived: (req.user.has_staff_privileges) ? req.query.includeArchived : false,
        sort: req.query.sort,
        page: req.query.page,
        limit: req.query.limit,
      })
      res.json({ ok: true, data })
    } catch (err) {
      next(err)
    }
  })

  router.get('/export', requireRole('Admin', 'Staff', 'Manager'), (req, res, next) => {
    try {
      const csv = exportInventoryCsv(db, {
        search: req.query.search,
        category: req.query.category,
        status: req.query.status,
      })
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="learnobots-inventory-export.csv"')
      res.send(csv)
    } catch (err) {
      next(err)
    }
  })

  router.post('/import', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const csvText = requireString(req.body.csv, 'CSV content', { min: 5, max: 2_000_000 })
      const summary = importInventoryCsv(db, csvText, req.user, req.ip)
      res.status(summary.imported ? 201 : 400).json({ ok: summary.imported, data: summary })
    } catch (err) {
      next(err)
    }
  })

  router.get('/qr/:code', (req, res, next) => {
    try {
      const result = resolveQrCode(db, decodeURIComponent(req.params.code))
      res.json({ ok: true, data: result })
    } catch (err) {
      next(err)
    }
  })

  router.get('/units/:id', (req, res, next) => {
    try {
      const unit = getUnitDetail(db, req.params.id)
      res.json({ ok: true, data: unit })
    } catch (err) {
      next(err)
    }
  })

  router.patch('/units/:id', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const unit = updateUnit(db, req.params.id, req.body, req.user, req.ip)
      res.json({ ok: true, data: unit })
    } catch (err) {
      next(err)
    }
  })

  router.post('/upload-image', requireRole('Admin', 'Staff'), ...upload.singleImage, (req, res) => {
    res.json({ ok: true, data: { image_url: req.savedImageUrl || '' } })
  })

  router.get('/:id', (req, res, next) => {
    try {
      const item = getItemDetail(db, req.params.id)
      res.json({ ok: true, data: item })
    } catch (err) {
      next(err)
    }
  })

  router.post('/', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const item = createItem(db, req.body, req.user, req.ip)
      res.status(201).json({ ok: true, data: item })
    } catch (err) {
      next(err)
    }
  })

  router.put('/:id', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const item = updateItem(db, req.params.id, req.body, req.user, req.ip)
      res.json({ ok: true, data: item })
    } catch (err) {
      next(err)
    }
  })

  router.post('/:id/adjust', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const item = adjustStock(db, req.params.id, req.body, req.user, req.ip)
      res.json({ ok: true, data: item })
    } catch (err) {
      next(err)
    }
  })

  router.delete('/:id', requireRole('Admin'), (req, res, next) => {
    try {
      const item = archiveItem(db, req.params.id, req.user, req.ip)
      res.json({ ok: true, data: item })
    } catch (err) {
      next(err)
    }
  })

  return router
}
