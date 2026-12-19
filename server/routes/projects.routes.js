import express from 'express'
import {
  completeProject,
  createProject,
  getProjectDetail,
  listProjects,
  updateProject,
} from '../services/project.service.js'

export function createProjectsRouter(db, { requireAuth, requireRole }) {
  const router = express.Router()

  router.use(requireAuth)

  router.get('/', (req, res, next) => {
    try {
      const projects = listProjects(db, {
        status: req.query.status || 'All',
        search: req.query.search,
      })
      res.json({ ok: true, data: projects })
    } catch (err) {
      next(err)
    }
  })

  router.get('/:id', (req, res, next) => {
    try {
      const project = getProjectDetail(db, req.params.id)
      res.json({ ok: true, data: project })
    } catch (err) {
      next(err)
    }
  })

  router.post('/', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const project = createProject(db, req.body, req.user, req.ip)
      res.status(201).json({ ok: true, data: project })
    } catch (err) {
      next(err)
    }
  })

  router.put('/:id', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const project = updateProject(db, req.params.id, req.body, req.user, req.ip)
      res.json({ ok: true, data: project })
    } catch (err) {
      next(err)
    }
  })

  router.post('/:id/complete', requireRole('Admin', 'Staff'), (req, res, next) => {
    try {
      const project = completeProject(db, req.params.id, req.body, req.user, req.ip)
      res.json({ ok: true, data: project })
    } catch (err) {
      next(err)
    }
  })

  return router
}
