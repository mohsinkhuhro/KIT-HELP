import fs from 'node:fs'
import path from 'node:path'

export function createBackup(db, backupDir, retentionDays = 30) {
  fs.mkdirSync(backupDir, { recursive: true })
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupFile = path.join(backupDir, `inventory-backup-${timestamp}.db`)
  const escaped = backupFile.replace(/'/g, "''")
  db.exec(`VACUUM INTO '${escaped}'`)

  // Prune backups older than retentionDays
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000
  for (const file of fs.readdirSync(backupDir)) {
    if (!file.startsWith('inventory-backup-') || !file.endsWith('.db')) continue
    const full = path.join(backupDir, file)
    const stat = fs.statSync(full)
    if (stat.mtimeMs < cutoffMs) {
      fs.unlinkSync(full)
    }
  }

  return backupFile
}
