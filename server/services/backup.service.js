import fs from 'node:fs'
import path from 'node:path'

export function createBackup(db, backupDir, retentionDays = 30) {
  fs.mkdirSync(backupDir, { recursive: true })

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupFile = path.join(backupDir, `inventory-backup-${timestamp}.db`)
  const escaped = backupFile.replace(/'/g, "''")

  db.exec(`VACUUM INTO '${escaped}'`)

  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000

  const backupPattern = /^inventory-backup-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.db$/

  for (const file of fs.readdirSync(backupDir)) {
    if (!backupPattern.test(file)) continue

    const full = path.join(backupDir, file)
    const stat = fs.lstatSync(full)

    if (stat.isFile() && stat.mtimeMs < cutoffMs) {
      fs.unlinkSync(full)
    }
  }

  return backupFile
}