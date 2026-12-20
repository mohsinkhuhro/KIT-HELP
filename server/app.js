import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { getConfig } from './config/env.js'
import { openDatabase } from './db/connection.js'
import { runMigrations } from './db/migrate.js'
import { createAuthMiddleware } from './middleware/auth.js'
import { csrfProtection } from './middleware/csrf.js'
import { createAuthRateLimiter } from './middleware/rateLimiter.js'
import { createImageUpload } from './middleware/upload.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { createAuthRouter } from './routes/auth.routes.js'
import { createUsersRouter } from './routes/users.routes.js'
import { createInventoryRouter } from './routes/inventory.routes.js'
import { createKitsRouter } from './routes/kits.routes.js'
import { createProjectsRouter } from './routes/projects.routes.js'
import { createTransactionsRouter } from './routes/transactions.routes.js'
import { createRequestsRouter } from './routes/requests.routes.js'
import { createDashboardRouter } from './routes/dashboard.routes.js'
import { createAuditRouter } from './routes/audit.routes.js'
import { createSettingsRouter } from './routes/settings.routes.js'

export function createApp(options = {}) {
  const config = { ...getConfig(), ...options.config }
  const db = options.db || openDatabase(config.dbPath)
  runMigrations(db)

  const app = express()
  app.set('trust proxy', 1)

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          mediaSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  )

  app.use(cookieParser())
  app.use(express.json({ limit: '4mb' }))
  app.use(express.urlencoded({ extended: false }))

  // Serve uploaded images safely
  fs.mkdirSync(config.uploadDir, { recursive: true })
  app.use(
    '/uploads',
    express.static(config.uploadDir, {
      fallthrough: true,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Cache-Control', 'public, max-age=86400')
      },
    })
  )

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() })
  })

  // Apply CSRF protection to all mutating /api requests
  app.use('/api', csrfProtection)

  const { requireAuth, requireRole } = createAuthMiddleware(db, config)
  const authLimiter = createAuthRateLimiter(options.rateLimitOptions || {
    max: config.isTest ? 500 : 15,
  })
  const upload = createImageUpload(config.uploadDir)

  app.use('/api/auth', createAuthRouter(db, config, { requireAuth, authLimiter }))
  app.use('/api/users', createUsersRouter(db, { requireAuth, requireRole }))
  app.use('/api/inventory', createInventoryRouter(db, { requireAuth, requireRole, upload }))
  app.use('/api/kits', createKitsRouter(db, { requireAuth, requireRole }))
  app.use('/api/projects', createProjectsRouter(db, { requireAuth, requireRole }))
  app.use('/api/transactions', createTransactionsRouter(db, { requireAuth, requireRole }))
  app.use('/api/requests', createRequestsRouter(db, { requireAuth, requireRole }))
  app.use('/api/dashboard', createDashboardRouter(db, { requireAuth }))
  app.use('/api/audit', createAuditRouter(db, { requireAuth, requireRole }))
  app.use('/api/settings', createSettingsRouter(db, config, { requireAuth, requireRole }))

  app.use('/api/*', notFoundHandler)

  // Serve built frontend in production or when dist exists
  const distDir = path.resolve(process.cwd(), 'dist')
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
          }
        },
      })
    )
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        return next()
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
      res.sendFile(path.join(distDir, 'index.html'))
    })
  }

  app.use(notFoundHandler)
  app.use(errorHandler)

  return { app, db, config }
}
