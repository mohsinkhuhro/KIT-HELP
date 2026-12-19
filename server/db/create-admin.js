import { getConfig } from '../config/env.js'
import { openDatabase, nextCode, withImmediateTransaction } from './connection.js'
import { runMigrations } from './migrate.js'
import { hashPassword } from '../utils/crypto.js'
import { requireEmail, requirePassword, requireString } from '../utils/validation.js'
import { recordAudit } from '../services/audit.service.js'

export async function createInitialAdmin({ name, email, password, phone = '' }) {
  const cfg = getConfig()
  const db = openDatabase(cfg.dbPath)
  try {
    runMigrations(db)
    const cleanName = requireString(name, 'Name', { min: 2, max: 120 })
    const cleanEmail = requireEmail(email)
    requirePassword(password)
    const passwordHash = await hashPassword(password)

    return withImmediateTransaction(db, () => {
      const existing = db.prepare('SELECT id, role FROM users WHERE email = ?').get(cleanEmail)
      if (existing) {
        return { created: false, message: `User ${cleanEmail} already exists (role: ${existing.role})` }
      }
      const userCode = nextCode(db, 'users', 'user_code', 'USR')
      const result = db.prepare(`
        INSERT INTO users (user_code, name, email, phone, password_hash, role, status, approved_at)
        VALUES (?, ?, ?, ?, ?, 'Admin', 'active', datetime('now'))
      `).run(userCode, cleanName, cleanEmail, phone, passwordHash)

      recordAudit(db, {
        actor: { id: Number(result.lastInsertRowid), name: cleanName, role: 'Admin' },
        action: 'USER_CREATED',
        entityType: 'user',
        entityId: userCode,
        newValues: { email: cleanEmail, role: 'Admin', status: 'active', method: 'cli_setup' },
      })

      return { created: true, userId: Number(result.lastInsertRowid), userCode, email: cleanEmail }
    })
  } finally {
    db.close()
  }
}

const isDirectRun = process.argv[1] && process.argv[1].endsWith('create-admin.js')
if (isDirectRun) {
  const name = process.env.ADMIN_NAME || process.argv[2] || 'System Administrator'
  const email = process.env.ADMIN_EMAIL || process.argv[3]
  const password = process.env.ADMIN_PASSWORD || process.argv[4]

  if (!email || !password) {
    console.error('Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run db:create-admin')
    process.exit(1)
  }

  createInitialAdmin({ name, email, password })
    .then((res) => {
      console.log(res.created ? `Created Admin ${res.email} (${res.userCode})` : res.message)
    })
    .catch((err) => {
      console.error('Failed to create admin:', err.message)
      process.exit(1)
    })
}
