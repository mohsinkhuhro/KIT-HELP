import { getConfig } from '../config/env.js'
import { openDatabase, nextCode, withImmediateTransaction } from './connection.js'
import { runMigrations } from './migrate.js'
import { hashPassword } from '../utils/crypto.js'
import { recordAudit } from '../services/audit.service.js'

export async function seedDatabase(db) {
  runMigrations(db)

  const existingUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get()
  if (existingUsers.count > 0) {
    return { seeded: false, message: 'Database already contains data; skipping seed.' }
  }

  const adminPass = await hashPassword(process.env.ADMIN_PASSWORD || 'Admin@1234')
  const staffPass = await hashPassword('Staff@1234')
  const managerPass = await hashPassword('Manager@1234')
  const memberPass = await hashPassword('Member@1234')

  withImmediateTransaction(db, () => {
    // 1. Seed Users (all 4 roles + 1 pending registration)
    const usersToCreate = [
      { name: 'Ayesha Khan', email: 'admin@learnobots.local', phone: '+92-300-5550101', hash: adminPass, role: 'Admin', status: 'active' },
      { name: 'Bilal Ahmed', email: 'staff@learnobots.local', phone: '+92-300-5550102', hash: staffPass, role: 'Staff', status: 'active' },
      { name: 'Dr. Mehvish Rashid', email: 'manager@learnobots.local', phone: '+92-300-5550103', hash: managerPass, role: 'Manager', status: 'active' },
      { name: 'Muhammad Aniq Nasir', email: 'member@learnobots.local', phone: '+92-300-5550104', hash: memberPass, role: 'Member', status: 'active' },
      { name: 'Sara Tariq', email: 'sara@learnobots.local', phone: '+92-300-5550105', hash: memberPass, role: 'Member', status: 'pending' },
    ]

    const userIds = {}
    for (const u of usersToCreate) {
      const code = nextCode(db, 'users', 'user_code', 'USR')
      const res = db.prepare(`
        INSERT INTO users (user_code, name, email, phone, password_hash, role, status, approved_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'active' THEN datetime('now') ELSE NULL END)
      `).run(code, u.name, u.email, u.phone, u.hash, u.role, u.status, u.status)
      userIds[u.role + (u.status === 'pending' ? '_pending' : '')] = Number(res.lastInsertRowid)
    }

    const adminActor = { id: userIds.Admin, name: 'Ayesha Khan', role: 'Admin' }

    // 2. Seed Inventory Items (bulk & individually tracked)
    const itemsData = [
      {
        name: 'DC Geared Motor 12V 300RPM',
        category: 'Actuators & Motors',
        description: 'High-torque metal gear DC motor for mobile robotics chassis',
        unit: 'pcs',
        qty: 10,
        location: 'Rack A1 - Bin 02',
        threshold: 4,
        track: 0,
        cost: 12.5,
      },
      {
        name: 'Arduino Uno R3 Microcontroller',
        category: 'Controllers',
        description: 'ATmega328P microcontroller board with USB-B cable',
        unit: 'pcs',
        qty: 6,
        location: 'Cabinet B2 - Drawer 01',
        threshold: 3,
        track: 1,
        cost: 22.0,
      },
      {
        name: 'HC-SR04 Ultrasonic Distance Sensor',
        category: 'Sensors',
        description: '2cm-400cm non-contact sonar ranging module',
        unit: 'pcs',
        qty: 20,
        location: 'Rack A2 - Bin 05',
        threshold: 6,
        track: 0,
        cost: 3.2,
      },
      {
        name: 'L298N Dual H-Bridge Motor Driver',
        category: 'Power & Drivers',
        description: 'Dual channel motor controller module up to 2A per bridge',
        unit: 'pcs',
        qty: 12,
        location: 'Rack A1 - Bin 04',
        threshold: 4,
        track: 0,
        cost: 4.5,
      },
      {
        name: 'LiPo Battery 3S 2200mAh',
        category: 'Power & Drivers',
        description: '11.1V 30C rechargeable lithium polymer battery pack',
        unit: 'pcs',
        qty: 4,
        location: 'Fireproof Locker C1',
        threshold: 5, // Intentionally at/below threshold to demonstrate low-stock alert
        track: 1,
        cost: 28.0,
      },
      {
        name: 'Jumper Wire Bundle (M-M / M-F)',
        category: 'Wiring & Prototyping',
        description: '40-pin ribbon jumper wires for breadboard prototyping',
        unit: 'packs',
        qty: 25,
        location: 'Drawer D3',
        threshold: 5,
        track: 0,
        cost: 2.0,
      },
    ]

    const itemIds = {}
    for (const item of itemsData) {
      const code = nextCode(db, 'items', 'item_code', 'ITM')
      const res = db.prepare(`
        INSERT INTO items (
          item_code, name, category, description, unit_of_measure,
          quantity_on_hand, storage_location, purchase_date, purchase_cost,
          low_stock_threshold, track_individually, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '2026-09-15', ?, ?, ?, 'In Stock', ?)
      `).run(
        code, item.name, item.category, item.description, item.unit,
        item.qty, item.location, item.cost, item.threshold, item.track, userIds.Admin
      )
      const itemId = Number(res.lastInsertRowid)
      itemIds[item.name] = itemId

      if (item.track === 1) {
        for (let i = 1; i <= item.qty; i++) {
          const unitCode = nextCode(db, 'units', 'unit_code', 'UNT')
          db.prepare(`
            INSERT INTO units (unit_code, item_id, qr_code, serial_number, status, location)
            VALUES (?, ?, ?, ?, 'In Stock', ?)
          `).run(unitCode, itemId, `LOB:UNIT:${unitCode}`, `SN-${code}-${String(i).padStart(3, '0')}`, item.location)
        }
      }
    }

    // 3. Seed Kit Template
    const tplCode = nextCode(db, 'kit_templates', 'template_code', 'TPL')
    const tplRes = db.prepare(`
      INSERT INTO kit_templates (template_code, name, description, created_by)
      VALUES (?, 'Line Follower Robotics Kit', 'Standard workshop robotics kit with controller, motors, driver, and sonar sensor', ?)
    `).run(tplCode, userIds.Admin)
    const templateId = Number(tplRes.lastInsertRowid)

    const motorId = itemIds['DC Geared Motor 12V 300RPM']
    const arduinoId = itemIds['Arduino Uno R3 Microcontroller']
    const sensorId = itemIds['HC-SR04 Ultrasonic Distance Sensor']
    const driverId = itemIds['L298N Dual H-Bridge Motor Driver']

    db.prepare('INSERT INTO kit_template_items (template_id, item_id, required_quantity) VALUES (?, ?, ?)').run(templateId, arduinoId, 1)
    db.prepare('INSERT INTO kit_template_items (template_id, item_id, required_quantity) VALUES (?, ?, ?)').run(templateId, motorId, 2)
    db.prepare('INSERT INTO kit_template_items (template_id, item_id, required_quantity) VALUES (?, ?, ?)').run(templateId, driverId, 1)
    db.prepare('INSERT INTO kit_template_items (template_id, item_id, required_quantity) VALUES (?, ?, ?)').run(templateId, sensorId, 1)

    // 4. Create 2 physical kits from template (Kit-01 complete, Kit-02 incomplete missing sensor)
    const kit1Code = nextCode(db, 'kits', 'kit_code', 'KIT')
    const kit1Res = db.prepare(`
      INSERT INTO kits (kit_code, name, template_id, qr_code, location, status, created_by)
      VALUES (?, 'Line Follower Kit #1', ?, ?, 'Kit Shelf S1', 'In Stock', ?)
    `).run(kit1Code, templateId, `LOB:KIT:${kit1Code}`, userIds.Staff)
    const kit1Id = Number(kit1Res.lastInsertRowid)

    db.prepare('INSERT INTO kit_contents (kit_id, item_id, quantity) VALUES (?, ?, ?)').run(kit1Id, arduinoId, 1)
    db.prepare('INSERT INTO kit_contents (kit_id, item_id, quantity) VALUES (?, ?, ?)').run(kit1Id, motorId, 2)
    db.prepare('INSERT INTO kit_contents (kit_id, item_id, quantity) VALUES (?, ?, ?)').run(kit1Id, driverId, 1)
    db.prepare('INSERT INTO kit_contents (kit_id, item_id, quantity) VALUES (?, ?, ?)').run(kit1Id, sensorId, 1)
    // Link one physical Arduino unit to Kit #1
    const firstArduinoUnit = db.prepare('SELECT id FROM units WHERE item_id = ? AND kit_id IS NULL ORDER BY id LIMIT 1').get(arduinoId)
    if (firstArduinoUnit) {
      db.prepare('UPDATE units SET kit_id = ?, location = ? WHERE id = ?').run(kit1Id, 'Kit Shelf S1 (Kit #1)', firstArduinoUnit.id)
    }

    const kit2Code = nextCode(db, 'kits', 'kit_code', 'KIT')
    const kit2Res = db.prepare(`
      INSERT INTO kits (kit_code, name, template_id, qr_code, location, status, notes, created_by)
      VALUES (?, 'Line Follower Kit #2', ?, ?, 'Kit Shelf S1', 'Incomplete', 'Awaiting replacement ultrasonic sensor', ?)
    `).run(kit2Code, templateId, `LOB:KIT:${kit2Code}`, userIds.Staff)
    const kit2Id = Number(kit2Res.lastInsertRowid)

    db.prepare('INSERT INTO kit_contents (kit_id, item_id, quantity) VALUES (?, ?, ?)').run(kit2Id, arduinoId, 1)
    db.prepare('INSERT INTO kit_contents (kit_id, item_id, quantity) VALUES (?, ?, ?)').run(kit2Id, motorId, 2)
    db.prepare('INSERT INTO kit_contents (kit_id, item_id, quantity) VALUES (?, ?, ?)').run(kit2Id, driverId, 1)
    const secondArduinoUnit = db.prepare('SELECT id FROM units WHERE item_id = ? AND kit_id IS NULL ORDER BY id LIMIT 1').get(arduinoId)
    if (secondArduinoUnit) {
      db.prepare('UPDATE units SET kit_id = ?, location = ? WHERE id = ?').run(kit2Id, 'Kit Shelf S1 (Kit #2)', secondArduinoUnit.id)
    }

    // 5. Seed Active Project
    const prjCode = nextCode(db, 'projects', 'project_code', 'PRJ')
    const prjRes = db.prepare(`
      INSERT INTO projects (project_code, title, description, status, start_date, created_by)
      VALUES (?, 'SEECS Robotics Bootcamp 2026', 'Hands-on autonomous line following and obstacle avoidance workshop for freshmen', 'Active', '2026-12-01', ?)
    `).run(prjCode, userIds.Admin)
    const projectId = Number(prjRes.lastInsertRowid)

    db.prepare('INSERT INTO project_members (project_id, user_id, role_in_project) VALUES (?, ?, ?)').run(projectId, userIds.Member, 'Lead Builder')
    db.prepare('INSERT INTO project_members (project_id, user_id, role_in_project) VALUES (?, ?, ?)').run(projectId, userIds.Staff, 'Lab Supervisor')

    // 6. Seed Pending Request from Member
    const reqCode = nextCode(db, 'requests', 'request_code', 'REQ')
    db.prepare(`
      INSERT INTO requests (
        request_code, requester_id, resource_type, kit_id, quantity,
        project_id, needed_from, needed_until, purpose, status
      ) VALUES (?, ?, 'kit', ?, 1, ?, '2026-12-18', '2026-12-28', 'Line follower testing track calibration', 'Pending')
    `).run(reqCode, userIds.Member, kit1Id, projectId)

    recordAudit(db, {
      actor: adminActor,
      action: 'SYSTEM_SEEDED',
      entityType: 'system',
      entityId: 'seed',
      newValues: { items: itemsData.length, kits: 2, projects: 1 },
    })
  })

  return { seeded: true, message: 'Initial sample data seeded successfully.' }
}

const isDirectRun = process.argv[1] && process.argv[1].endsWith('seed.js')
if (isDirectRun) {
  const cfg = getConfig()
  if (cfg.isProduction) {
    console.error('Demo seeding is disabled in production. Use npm run db:create-admin for initial setup.')
    process.exit(1)
  }
  const db = openDatabase(cfg.dbPath)
  seedDatabase(db)
    .then((res) => {
      console.log(res.message)
      db.close()
    })
    .catch((err) => {
      console.error('Seed failed:', err)
      db.close()
      process.exit(1)
    })
}
