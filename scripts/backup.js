import { getConfig } from '../server/config/env.js'
import { openDatabase } from '../server/db/connection.js'
import { createBackup } from '../server/services/backup.service.js'

const config = getConfig()
const db = openDatabase(config.dbPath)
try {
  const file = createBackup(db, config.backupDir, config.backupRetentionDays)
  console.log(`Backup created successfully: ${file}`)
} finally {
  db.close()
}
