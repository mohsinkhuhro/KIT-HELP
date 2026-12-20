import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { getConfig } from '../server/config/env.js'
import { runMigrations } from '../server/db/migrate.js'

function checkSidecars(file) {
  for (const suffix of ['-wal', '-shm', '-journal']) {
    if (fs.existsSync(file + suffix)) {
      throw new Error(
        `Found ${file + suffix}. Stop the app and close SQLite connections first.`
      )
    }
  }
}

function validate(file) {
  const db = new DatabaseSync(file, { readOnly: true })
  const reference = new DatabaseSync(':memory:')

  try {
    runMigrations(reference)

    const schema = `
      SELECT type, name, sql FROM sqlite_schema
      WHERE name NOT GLOB 'sqlite_*'
      ORDER BY type, name
    `

    const expected = reference.prepare(schema).all()
    const actual = db.prepare(schema).all()

    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(
        'Backup schema does not match this KIT-HELP version.'
      )
    }

    const versions = `
      SELECT version FROM schema_migrations ORDER BY version
    `

    if (
      JSON.stringify(db.prepare(versions).all()) !==
      JSON.stringify(reference.prepare(versions).all())
    ) {
      throw new Error('Migration versions do not match.')
    }

    const integrity = db.prepare('PRAGMA integrity_check').get()

    if (integrity?.integrity_check !== 'ok') {
      throw new Error('SQLite integrity check failed.')
    }

    const foreignKeyError = db.prepare('PRAGMA foreign_key_check').get()

    if (foreignKeyError) {
      throw new Error('Backup contains broken foreign key references.')
    }
  } finally {
    db.close()
    reference.close()
  }
}

function restore() {
  if (!process.argv[2]) {
    throw new Error('Usage: node scripts/restore.js <backup-file>')
  }

  const source = path.resolve(process.argv[2])
  const target = getConfig().dbPath

  if (!fs.lstatSync(source).isFile() || source === target) {
    throw new Error('Select a separate regular backup file.')
  }

  checkSidecars(source)
  checkSidecars(target)

  const dir = path.dirname(target)
  fs.mkdirSync(dir, { recursive: true })

  const temp = fs.mkdtempSync(path.join(dir, '.restore-'))
  const staged = path.join(temp, 'verified.db')

  try {
    fs.copyFileSync(source, staged)

    validate(staged)

    if (fs.existsSync(target)) {
      const current = fs.lstatSync(target)
      const input = fs.statSync(source)

      if (
        !current.isFile() ||
        (current.dev === input.dev && current.ino === input.ino)
      ) {
        throw new Error(
          'Invalid destination or source points to the live database.'
        )
      }

      const safety = `${target}.pre-restore-${Date.now()}.bak`

      fs.copyFileSync(target, safety, fs.constants.COPYFILE_EXCL)

      console.log('Safety copy saved:', safety)
    }

    checkSidecars(target)

    fs.renameSync(staged, target)

    console.log('Database restored:', target)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
}

try {
  restore()
} catch (error) {
  console.error('Restore error:', error.message)
  process.exitCode = 1
}