import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { getConfig } from '../server/config/env.js'

const backupPathArg = process.argv[2]
if (!backupPathArg) {
  console.error('Usage: node scripts/restore.js <path-to-backup-db-file>')
  process.exit(1)
}

const config = getConfig()
const sourcePath = path.resolve(process.cwd(), backupPathArg)
if (!fs.existsSync(sourcePath)) {
  console.error(`Backup file not found: ${sourcePath}`)
  process.exit(1)
}

// Verify integrity of backup before overwriting live database
const checkDb = new DatabaseSync(sourcePath, { readOnly: true })
const integrity = checkDb.prepare('PRAGMA integrity_check').get()
checkDb.close()
if (!integrity || integrity.integrity_check !== 'ok') {
  console.error('Backup integrity check failed:', integrity)
  process.exit(1)
}

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true })
if (fs.existsSync(config.dbPath)) {
  const safetyCopy = `${config.dbPath}.pre-restore-${Date.now()}.bak`
  fs.copyFileSync(config.dbPath, safetyCopy)
  console.log(`Saved pre-restore safety copy: ${safetyCopy}`)
}

// Remove WAL/SHM sidecar files if present before replacing main db file
for (const suffix of ['-wal', '-shm']) {
  const sidecar = `${config.dbPath}${suffix}`
  if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar)
}

fs.copyFileSync(sourcePath, config.dbPath)
console.log(`Database restored successfully from ${sourcePath} to ${config.dbPath}`)
