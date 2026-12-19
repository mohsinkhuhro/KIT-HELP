import rateLimit from 'express-rate-limit'

export function createAuthRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs ?? 15 * 60 * 1000,
    max: options.max ?? 15,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: options.skipSuccessfulRequests ?? true,
    handler: (_req, res) => {
      res.status(429).json({
        ok: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many authentication attempts. Please wait a few minutes and try again.',
        },
      })
    },
  })
}
