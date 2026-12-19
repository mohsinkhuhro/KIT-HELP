import { AppError } from '../utils/validation.js'

export function notFoundHandler(req, res) {
  res.status(404).json({
    ok: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  })
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      ok: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    })
  }

  // SQLite constraint errors (UNIQUE, CHECK, FOREIGN KEY, TRIGGER ABORT)
  if (err && typeof err.code === 'string' && err.code.startsWith('ERR_SQLITE')) {
    const msg = err.message || ''
    if (msg.includes('UNIQUE constraint failed')) {
      return res.status(409).json({
        ok: false,
        error: {
          code: 'CONFLICT',
          message: 'A conflicting record or active assignment already exists.',
        },
      })
    }
    if (msg.includes('Audit log entries')) {
      return res.status(403).json({
        ok: false,
        error: {
          code: 'AUDIT_IMMUTABLE',
          message: 'Audit log entries are strictly read-only and cannot be modified or deleted.',
        },
      })
    }
    if (msg.includes('FOREIGN KEY constraint failed')) {
      return res.status(409).json({
        ok: false,
        error: {
          code: 'REFERENCE_CONFLICT',
          message: 'This record is referenced by active operations and cannot be removed.',
        },
      })
    }
    if (msg.includes('CHECK constraint failed')) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'CONSTRAINT_ERROR',
          message: 'Operation violates stock or quantity integrity constraints.',
        },
      })
    }
  }

  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      ok: false,
      error: {
        code: 'FILE_TOO_LARGE',
        message: 'Uploaded image exceeds the maximum allowed size of 3 MB.',
      },
    })
  }

  if (process.env.NODE_ENV !== 'test') {
    console.error('[Server Error]', err)
  }

  return res.status(500).json({
    ok: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred. Please try again.',
    },
  })
}
