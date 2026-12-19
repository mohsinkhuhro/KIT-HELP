import { AppError } from '../utils/validation.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Protects state-changing API endpoints against Cross-Site Request Forgery.
 * Requires a custom header (`X-Requested-With: XMLHttpRequest`) that cross-site
 * HTML forms or simple requests cannot attach without explicit CORS preflight.
 */
export function csrfProtection(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next()
  }
  const requestedWith = req.get('X-Requested-With')
  if (requestedWith !== 'XMLHttpRequest') {
    return next(new AppError(403, 'Missing required CSRF protection header.', 'CSRF_ERROR'))
  }
  return next()
}
