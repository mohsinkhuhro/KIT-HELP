export class AppError extends Error {
  constructor(status, message, code = 'ERROR', details = undefined) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export function requireString(value, fieldName, { min = 1, max = 500 } = {}) {
  if (typeof value !== 'string') {
    throw new AppError(400, `${fieldName} must be a text value`, 'VALIDATION_ERROR')
  }
  const trimmed = value.trim()
  if (trimmed.length < min) {
    throw new AppError(400, `${fieldName} is required (minimum ${min} characters)`, 'VALIDATION_ERROR')
  }
  if (trimmed.length > max) {
    throw new AppError(400, `${fieldName} cannot exceed ${max} characters`, 'VALIDATION_ERROR')
  }
  return trimmed
}

export function optionalString(value, fieldName, { max = 2000 } = {}) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    throw new AppError(400, `${fieldName} must be text`, 'VALIDATION_ERROR')
  }
  const trimmed = value.trim()
  if (trimmed.length > max) {
    throw new AppError(400, `${fieldName} cannot exceed ${max} characters`, 'VALIDATION_ERROR')
  }
  return trimmed
}

export function requireEmail(value) {
  const email = requireString(value, 'Email', { min: 5, max: 254 }).toLowerCase()
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(email)) {
    throw new AppError(400, 'Please enter a valid email address', 'VALIDATION_ERROR')
  }
  return email
}

export function requirePassword(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) {
    throw new AppError(400, 'Password must be between 8 and 128 characters', 'VALIDATION_ERROR')
  }
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    throw new AppError(400, 'Password must include at least one letter and one number', 'VALIDATION_ERROR')
  }
  return value
}

export function requireInt(value, fieldName, { min = 0, max = 1_000_000 } = {}) {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new AppError(400, `${fieldName} must be a whole number between ${min} and ${max}`, 'VALIDATION_ERROR')
  }
  return num
}

export function optionalNonNegativeFloat(value, fieldName) {
  if (value === undefined || value === null || value === '') return null
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0 || num > 100_000_000) {
    throw new AppError(400, `${fieldName} must be a valid non-negative number`, 'VALIDATION_ERROR')
  }
  return Math.round(num * 100) / 100
}

export function optionalIsoDate(value, fieldName) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') {
    throw new AppError(400, `${fieldName} must be a valid date string`, 'VALIDATION_ERROR')
  }
  const trimmed = value.trim()
  if (!/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(trimmed)) {
    throw new AppError(400, `${fieldName} must use YYYY-MM-DD format`, 'VALIDATION_ERROR')
  }
  const date = new Date(trimmed)
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, `${fieldName} is not a valid calendar date`, 'VALIDATION_ERROR')
  }
  return trimmed.slice(0, 10)
}

export function requireEnum(value, fieldName, allowed) {
  if (!allowed.includes(value)) {
    throw new AppError(400, `${fieldName} must be one of: ${allowed.join(', ')}`, 'VALIDATION_ERROR')
  }
  return value
}

export function normalizePagination(query) {
  const page = Math.max(1, Number.parseInt(query.page || '1', 10) || 1)
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit || '20', 10) || 20))
  const offset = (page - 1) * limit
  return { page, limit, offset }
}
