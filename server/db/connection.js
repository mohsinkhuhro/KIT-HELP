import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  }
  const db = new DatabaseSync(dbPath)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `)
  return db
}

/**
 * Executes `fn` inside a strict serialized write transaction (BEGIN IMMEDIATE).
 * Guarantees that concurrent operations are serialized at the database level
 * and any thrown error rolls back all partial writes atomically.
 */
export function withImmediateTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn(db)
    db.exec('COMMIT')
    return result
  } catch (err) {
    try {
      db.exec('ROLLBACK')
    } catch {
      // Ignore rollback error if transaction was already closed
    }
    throw err
  }
}

export function nextCode(db, table, column, prefix, padLength = 4) {
  const row = db.prepare(`SELECT MAX(id) AS max_id FROM ${table}`).get()
  const nextNum = (row?.max_id || 0) + 1
  return `${prefix}-${String(nextNum).padStart(padLength, '0')}`
}
