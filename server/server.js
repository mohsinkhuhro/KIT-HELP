import { createApp } from './app.js'
import { createBackup } from './services/backup.service.js'

const { app, db, config } = createApp()

const server = app.listen(config.port, () => {
  console.log(`Learn O Bots Inventory API listening on http://localhost:${config.port} (${config.nodeEnv})`)
})

// Automatic periodic database backup (daily by default)
const backupIntervalMs = config.backupIntervalHours * 60 * 60 * 1000
const backupTimer = setInterval(() => {
  try {
    const file = createBackup(db, config.backupDir, config.backupRetentionDays)
    console.log(`[Backup] Created scheduled backup: ${file}`)
  } catch (err) {
    console.error('[Backup] Scheduled backup failed:', err.message)
  }
}, backupIntervalMs)
backupTimer.unref()

function shutdown() {
  clearInterval(backupTimer)
  server.close(() => {
    db.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
