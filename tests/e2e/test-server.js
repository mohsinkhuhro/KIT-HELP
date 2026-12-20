import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createApp } from '../../server/app.js'
import { seedDatabase } from '../../server/db/seed.js'

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lob-e2e-'))
const { app, db } = createApp({
  config: {
    nodeEnv: 'test',
    isTest: true,
    port: 4100,
    dbPath: path.join(tempDir, 'e2e.db'),
    uploadDir: path.join(tempDir, 'uploads'),
    backupDir: path.join(tempDir, 'backups'),
    cookieSecure: false,
  },
  rateLimitOptions: { max: 1000 },
})

process.env.ADMIN_PASSWORD = 'Admin@1234'
await seedDatabase(db)

const server = app.listen(4100, () => {
  console.log('E2E test server listening on http://localhost:4100')
})

function cleanup() {
  server.close(() => {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
    process.exit(0)
  })
}

process.on('SIGINT', cleanup)
process.on('SIGTERM', cleanup)