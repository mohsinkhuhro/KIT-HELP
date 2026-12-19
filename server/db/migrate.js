import { getConfig } from '../config/env.js'
import { openDatabase } from './connection.js'

export function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `)

  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version)
  )

  const migrations = [
    {
      version: 1,
      name: 'initial_schema',
      sql: `
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_code TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          phone TEXT DEFAULT '',
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'Member' CHECK (role IN ('Admin', 'Staff', 'Manager', 'Member')),
          is_staff_dual INTEGER NOT NULL DEFAULT 0 CHECK (is_staff_dual IN (0, 1)),
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'deactivated')),
          approved_by INTEGER REFERENCES users(id),
          approved_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          last_activity_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          ip_address TEXT DEFAULT '',
          user_agent TEXT DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

        CREATE TABLE IF NOT EXISTS password_reset_tokens (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT UNIQUE NOT NULL,
          expires_at TEXT NOT NULL,
          used_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_by INTEGER REFERENCES users(id),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT OR IGNORE INTO app_settings (key, value) VALUES
          ('organization_name', 'Learn O Bots'),
          ('session_inactivity_minutes', '30'),
          ('default_low_stock_threshold', '5'),
          ('allow_incomplete_kit_checkout', 'false');

        CREATE TABLE IF NOT EXISTS items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          item_code TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          description TEXT DEFAULT '',
          image_url TEXT DEFAULT '',
          unit_of_measure TEXT NOT NULL DEFAULT 'pcs',
          quantity_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
          repair_quantity INTEGER NOT NULL DEFAULT 0 CHECK (repair_quantity >= 0),
          storage_location TEXT NOT NULL DEFAULT '',
          purchase_date TEXT,
          purchase_cost REAL CHECK (purchase_cost IS NULL OR purchase_cost >= 0),
          low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
          track_individually INTEGER NOT NULL DEFAULT 0 CHECK (track_individually IN (0, 1)),
          status TEXT NOT NULL DEFAULT 'In Stock' CHECK (
            status IN ('In Stock', 'Checked Out', 'In Project', 'Under Repair', 'Lost/Damaged', 'Retired')
          ),
          is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
          created_by INTEGER REFERENCES users(id),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
        CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
        CREATE INDEX IF NOT EXISTS idx_items_archived ON items(is_archived);
        CREATE INDEX IF NOT EXISTS idx_items_name ON items(name);

        CREATE TABLE IF NOT EXISTS kit_templates (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          template_code TEXT UNIQUE NOT NULL,
          name TEXT UNIQUE NOT NULL,
          description TEXT DEFAULT '',
          image_url TEXT DEFAULT '',
          is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
          created_by INTEGER REFERENCES users(id),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS kit_template_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          template_id INTEGER NOT NULL REFERENCES kit_templates(id) ON DELETE CASCADE,
          item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
          required_quantity INTEGER NOT NULL CHECK (required_quantity > 0),
          UNIQUE(template_id, item_id)
        );

        CREATE TABLE IF NOT EXISTS kits (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kit_code TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          template_id INTEGER NOT NULL REFERENCES kit_templates(id) ON DELETE RESTRICT,
          qr_code TEXT UNIQUE NOT NULL,
          location TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'In Stock' CHECK (
            status IN ('In Stock', 'In Project', 'Under Repair', 'Incomplete', 'Retired')
          ),
          notes TEXT DEFAULT '',
          created_by INTEGER REFERENCES users(id),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_kits_template ON kits(template_id);
        CREATE INDEX IF NOT EXISTS idx_kits_status ON kits(status);

        CREATE TABLE IF NOT EXISTS units (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          unit_code TEXT UNIQUE NOT NULL,
          item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
          qr_code TEXT UNIQUE NOT NULL,
          serial_number TEXT DEFAULT '',
          status TEXT NOT NULL DEFAULT 'In Stock' CHECK (
            status IN ('In Stock', 'Checked Out', 'In Project', 'Under Repair', 'Lost/Damaged', 'Retired')
          ),
          location TEXT NOT NULL DEFAULT '',
          kit_id INTEGER REFERENCES kits(id) ON DELETE SET NULL,
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_units_item ON units(item_id);
        CREATE INDEX IF NOT EXISTS idx_units_status ON units(status);
        CREATE INDEX IF NOT EXISTS idx_units_kit ON units(kit_id);

        CREATE TABLE IF NOT EXISTS kit_contents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kit_id INTEGER NOT NULL REFERENCES kits(id) ON DELETE CASCADE,
          item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
          quantity INTEGER NOT NULL CHECK (quantity >= 0),
          UNIQUE(kit_id, item_id)
        );
        CREATE INDEX IF NOT EXISTS idx_kit_contents_item ON kit_contents(item_id);

        CREATE TABLE IF NOT EXISTS projects (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          project_code TEXT UNIQUE NOT NULL,
          title TEXT NOT NULL,
          description TEXT DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Completed')),
          start_date TEXT,
          end_date TEXT,
          completed_at TEXT,
          created_by INTEGER REFERENCES users(id),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);

        CREATE TABLE IF NOT EXISTS project_members (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          role_in_project TEXT NOT NULL DEFAULT 'Member',
          assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE(project_id, user_id)
        );

        CREATE TABLE IF NOT EXISTS requests (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          request_code TEXT UNIQUE NOT NULL,
          requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          resource_type TEXT NOT NULL CHECK (resource_type IN ('item', 'kit')),
          item_id INTEGER REFERENCES items(id) ON DELETE RESTRICT,
          kit_id INTEGER REFERENCES kits(id) ON DELETE RESTRICT,
          quantity INTEGER NOT NULL CHECK (quantity > 0),
          project_id INTEGER REFERENCES projects(id) ON DELETE RESTRICT,
          proposed_project_title TEXT DEFAULT '',
          needed_from TEXT NOT NULL,
          needed_until TEXT,
          purpose TEXT DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Pending' CHECK (
            status IN ('Pending', 'Approved', 'Declined', 'Fulfilled', 'Cancelled')
          ),
          decision_by INTEGER REFERENCES users(id),
          decision_at TEXT,
          decision_comment TEXT DEFAULT '',
          fulfilled_transaction_id INTEGER,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_requests_requester ON requests(requester_id);
        CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status);

        CREATE TABLE IF NOT EXISTS assignments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          assignment_code TEXT UNIQUE NOT NULL,
          project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
          resource_type TEXT NOT NULL CHECK (resource_type IN ('item', 'unit', 'kit')),
          item_id INTEGER REFERENCES items(id) ON DELETE RESTRICT,
          unit_id INTEGER REFERENCES units(id) ON DELETE RESTRICT,
          kit_id INTEGER REFERENCES kits(id) ON DELETE RESTRICT,
          quantity_assigned INTEGER NOT NULL CHECK (quantity_assigned > 0),
          quantity_returned INTEGER NOT NULL DEFAULT 0 CHECK (quantity_returned >= 0),
          quantity_consumed_or_lost INTEGER NOT NULL DEFAULT 0 CHECK (quantity_consumed_or_lost >= 0),
          responsible_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          checked_out_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          checked_out_at TEXT NOT NULL DEFAULT (datetime('now')),
          expected_return_date TEXT,
          returned_at TEXT,
          status TEXT NOT NULL DEFAULT 'Active' CHECK (
            status IN ('Active', 'Returned', 'Consumed', 'Lost', 'Retained')
          ),
          request_id INTEGER REFERENCES requests(id),
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          CHECK (quantity_returned + quantity_consumed_or_lost <= quantity_assigned)
        );
        CREATE INDEX IF NOT EXISTS idx_assignments_project ON assignments(project_id);
        CREATE INDEX IF NOT EXISTS idx_assignments_status ON assignments(status);
        CREATE INDEX IF NOT EXISTS idx_assignments_item ON assignments(item_id);
        CREATE INDEX IF NOT EXISTS idx_assignments_unit ON assignments(unit_id);
        CREATE INDEX IF NOT EXISTS idx_assignments_kit ON assignments(kit_id);
        CREATE INDEX IF NOT EXISTS idx_assignments_user ON assignments(responsible_user_id);

        -- Enforce at database engine level that an individual unit or physical kit
        -- cannot have two simultaneous active assignments
        CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_unit_assignment
          ON assignments(unit_id) WHERE unit_id IS NOT NULL AND status = 'Active';
        CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_kit_assignment
          ON assignments(kit_id) WHERE kit_id IS NOT NULL AND status = 'Active';

        CREATE TABLE IF NOT EXISTS transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          transaction_ref TEXT UNIQUE NOT NULL,
          type TEXT NOT NULL CHECK (
            type IN ('check_out', 'check_in', 'stock_adjustment', 'project_disposition')
          ),
          resource_type TEXT NOT NULL CHECK (resource_type IN ('item', 'unit', 'kit')),
          item_id INTEGER REFERENCES items(id),
          unit_id INTEGER REFERENCES units(id),
          kit_id INTEGER REFERENCES kits(id),
          assignment_id INTEGER REFERENCES assignments(id),
          project_id INTEGER REFERENCES projects(id),
          request_id INTEGER REFERENCES requests(id),
          quantity INTEGER NOT NULL,
          receiving_user_id INTEGER REFERENCES users(id),
          staff_user_id INTEGER NOT NULL REFERENCES users(id),
          expected_return_date TEXT,
          condition_status TEXT DEFAULT '',
          missing_parts_json TEXT DEFAULT '',
          damaged_parts_json TEXT DEFAULT '',
          reason TEXT DEFAULT '',
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_transactions_created ON transactions(created_at);
        CREATE INDEX IF NOT EXISTS idx_transactions_project ON transactions(project_id);
        CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);

        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          actor_id INTEGER REFERENCES users(id),
          actor_name TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          action TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          quantity INTEGER,
          previous_values TEXT,
          new_values TEXT,
          project_id INTEGER REFERENCES projects(id),
          authorizing_user_id INTEGER REFERENCES users(id),
          ip_address TEXT DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
        CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_id);
        CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
        CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);

        -- Tamper resistance: prevent updates and deletes on audit_logs at DB level
        CREATE TRIGGER IF NOT EXISTS prevent_audit_update
        BEFORE UPDATE ON audit_logs
        BEGIN
          SELECT RAISE(ABORT, 'Audit log entries are read-only and cannot be modified');
        END;

        CREATE TRIGGER IF NOT EXISTS prevent_audit_delete
        BEFORE DELETE ON audit_logs
        BEGIN
          SELECT RAISE(ABORT, 'Audit log entries are read-only and cannot be deleted');
        END;
      `,
    },
  ]

  for (const migration of migrations) {
    if (!applied.has(migration.version)) {
      db.exec('BEGIN IMMEDIATE')
      try {
        db.exec(migration.sql)
        db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
          migration.version,
          migration.name
        )
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
    }
  }
}

// Allow running directly via `npm run db:migrate`
const isDirectRun = process.argv[1] && process.argv[1].endsWith('migrate.js')
if (isDirectRun) {
  const cfg = getConfig()
  const db = openDatabase(cfg.dbPath)
  runMigrations(db)
  console.log(`Database migrations completed at ${cfg.dbPath}`)
  db.close()
}
