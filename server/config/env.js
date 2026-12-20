import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config()

const ROOT_DIR = process.cwd()

export function getConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development'
  const port = Number.parseInt(process.env.PORT || '4000', 10)
  const dbPath = path.resolve(ROOT_DIR, process.env.DB_PATH || './data/inventory.db')
  const uploadDir = path.resolve(ROOT_DIR, process.env.UPLOAD_DIR || './uploads')
  const backupDir = path.resolve(ROOT_DIR, process.env.BACKUP_DIR || './backups')
  const sessionSecret = process.env.SESSION_SECRET || 'dev-only-insecure-secret-change-in-production'
  const sessionInactivityMinutes = Number.parseInt(process.env.SESSION_INACTIVITY_MINUTES || '30', 10)
  const cookieSecure = process.env.COOKIE_SECURE === 'true'
  const appOrigin = process.env.APP_ORIGIN || 'http://localhost:5173'
  const backupIntervalHours = Number.parseInt(process.env.BACKUP_INTERVAL_HOURS || '24', 10)
  const backupRetentionDays = Number.parseInt(process.env.BACKUP_RETENTION_DAYS || '30', 10)

  if (nodeEnv === 'production' && (!process.env.SESSION_SECRET || sessionSecret.length < 32 || sessionSecret.includes('change-me'))) {
    throw new Error('SESSION_SECRET must be set to a strong random value in production')
  }

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    isTest: nodeEnv === 'test',
    port: Number.isFinite(port) ? port : 4000,
    dbPath,
    uploadDir,
    backupDir,
    sessionSecret,
    sessionInactivityMinutes: Number.isFinite(sessionInactivityMinutes) && sessionInactivityMinutes > 0
      ? sessionInactivityMinutes
      : 30,
    cookieSecure,
    appOrigin,
    backupIntervalHours: Number.isFinite(backupIntervalHours) && backupIntervalHours > 0 ? backupIntervalHours : 24,
    backupRetentionDays: Number.isFinite(backupRetentionDays) && backupRetentionDays > 0 ? backupRetentionDays : 30,
  }
}
