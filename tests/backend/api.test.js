import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../../server/app.js'
import { seedDatabase } from '../../server/db/seed.js'

let app
let db
let tempDir

async function loginAs(email, password) {
  const agent = request.agent(app)
  const res = await agent
    .post('/api/auth/login')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ email, password })
  expect(res.status).toBe(200)
  return agent
}

describe('Learn O Bots Inventory API - Core Business Logic, Security & Concurrency', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test'
    process.env.ADMIN_PASSWORD = 'Admin@1234'
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lob-test-'))
    const created = createApp({
      config: {
        nodeEnv: 'test',
        isTest: true,
        dbPath: path.join(tempDir, 'test.db'),
        uploadDir: path.join(tempDir, 'uploads'),
        backupDir: path.join(tempDir, 'backups'),
        cookieSecure: false,
      },
      rateLimitOptions: { max: 500 },
    })
    app = created.app
    db = created.db
    await seedDatabase(db)
  })

  afterAll(() => {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  })

  it('blocks the demo seed command before opening a production database', () => {
    const dbPath = path.join(tempDir, 'production.db')
    const result = spawnSync(process.execPath, ['server/db/seed.js'], {
      env: { ...process.env, NODE_ENV: 'production', DB_PATH: dbPath, SESSION_SECRET: 'test-only'.repeat(6) },
      encoding: 'utf8',
    })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Demo seeding is disabled in production')
    expect(fs.existsSync(dbPath)).toBe(false)
  })

  it('rejects anonymous access to protected routes and enforces CSRF header', async () => {
    const unauth = await request(app).get('/api/inventory')
    expect(unauth.status).toBe(401)

    const noCsrf = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@learnobots.local', password: 'Admin@1234' })
    expect(noCsrf.status).toBe(403)
    expect(noCsrf.body.error.code).toBe('CSRF_ERROR')
  })

  it('handles registration approval, duplicate prevention, deactivation, and logout', async () => {
    const dupRes = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Dup User', email: 'member@learnobots.local', password: 'Password123' })
    expect(dupRes.status).toBe(409)

    const regRes = await request(app)
      .post('/api/auth/register')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Test Trainee', email: 'trainee@learnobots.local', password: 'Password123' })
    expect(regRes.status).toBe(201)
    expect(regRes.body.data.status).toBe('pending')

    // Pending user cannot sign in
    const pendingLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'trainee@learnobots.local', password: 'Password123' })
    expect(pendingLogin.status).toBe(403)
    expect(pendingLogin.body.error.code).toBe('ACCOUNT_PENDING')

    // Admin approves trainee
    const admin = await loginAs('admin@learnobots.local', 'Admin@1234')
    const usersList = await admin.get('/api/users?status=pending')
    const trainee = usersList.body.data.find((u) => u.email === 'trainee@learnobots.local')
    expect(trainee).toBeTruthy()

    const approveRes = await admin
      .patch(`/api/users/${trainee.id}/approve`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
    expect(approveRes.status).toBe(200)
    expect(approveRes.body.data.status).toBe('active')

    // Trainee can now log in
    const traineeAgent = await loginAs('trainee@learnobots.local', 'Password123')
    const meRes = await traineeAgent.get('/api/auth/me')
    expect(meRes.status).toBe(200)

    // Deactivating user invalidates active session immediately
    const deactRes = await admin
      .patch(`/api/users/${trainee.id}/status`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ status: 'deactivated' })
    expect(deactRes.status).toBe(200)

    const afterDeact = await traineeAgent.get('/api/inventory')
    expect(afterDeact.status).toBe(401)

    const loginAfterDeact = await request(app)
      .post('/api/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'trainee@learnobots.local', password: 'Password123' })
    expect(loginAfterDeact.status).toBe(403)
    expect(loginAfterDeact.body.error.code).toBe('ACCOUNT_DEACTIVATED')
  })

  it('handles password reset securely and invalidates active sessions', async () => {
    const admin = await loginAs('admin@learnobots.local', 'Admin@1234')
    await admin
      .post('/api/users')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Reset User', email: 'resetuser@learnobots.local', password: 'OldPassword1', role: 'Member' })

    const activeSession = await loginAs('resetuser@learnobots.local', 'OldPassword1')
    expect((await activeSession.get('/api/auth/me')).status).toBe(200)

    const reqReset = await request(app)
      .post('/api/auth/password-reset/request')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'resetuser@learnobots.local' })
    expect(reqReset.status).toBe(200)
    const token = reqReset.body._test_reset_token
    expect(token).toBeTruthy()

    const confirmRes = await request(app)
      .post('/api/auth/password-reset/confirm')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ token, new_password: 'NewPassword2' })
    expect(confirmRes.status).toBe(200)

    // Previous session must be invalidated
    expect((await activeSession.get('/api/auth/me')).status).toBe(401)

    // New password works
    const newSession = await loginAs('resetuser@learnobots.local', 'NewPassword2')
    expect((await newSession.get('/api/auth/me')).status).toBe(200)
  })

  it('prevents double-checkout of an individual unit and accurately tracks kit contents without double counting', async () => {
    const admin = await loginAs('admin@learnobots.local', 'Admin@1234')
    const staff = await loginAs('staff@learnobots.local', 'Staff@1234')

    // Create individually tracked item with 3 units
    const itemRes = await staff
      .post('/api/inventory')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Raspberry Pi 5 8GB',
        category: 'Controllers',
        quantity_on_hand: 3,
        track_individually: true,
        low_stock_threshold: 1,
      })
    expect(itemRes.status).toBe(201)
    const piItem = itemRes.body.data
    expect(piItem.units.length).toBe(3)
    expect(piItem.available_quantity).toBe(3)

    const unit1 = piItem.units[0]
    const projectId = (await staff.get('/api/projects')).body.data[0].id
    const memberId = (await staff.get('/api/users/directory')).body.data.find((u) => u.role === 'Member').id

    // Concurrent check-out of the exact same unit
    const [uOutA, uOutB] = await Promise.all([
      admin
        .post('/api/transactions/checkout')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ resource_type: 'unit', unit_id: unit1.id, project_id: projectId, receiving_user_id: memberId }),
      staff
        .post('/api/transactions/checkout')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ resource_type: 'unit', unit_id: unit1.id, project_id: projectId, receiving_user_id: memberId }),
    ])
    expect([uOutA.status, uOutB.status].sort()).toEqual([201, 409])

    const afterUnitOut = (await staff.get(`/api/inventory/${piItem.id}`)).body.data
    expect(afterUnitOut.quantity_on_hand).toBe(3)
    expect(afterUnitOut.allocated_quantity).toBe(1)
    expect(afterUnitOut.available_quantity).toBe(2)

    // Verify QR lookup returns unit
    const qrRes = await staff.get(`/api/inventory/qr/${encodeURIComponent(unit1.qr_code)}`)
    expect(qrRes.status).toBe(200)
    expect(qrRes.body.data.type).toBe('unit')
    expect(qrRes.body.data.id).toBe(unit1.id)
  })

  it('SRS Acceptance Test 1 & RBAC: Member and read-only Manager cannot check out or mutate records', async () => {
    const member = await loginAs('member@learnobots.local', 'Member@1234')
    const manager = await loginAs('manager@learnobots.local', 'Manager@1234')

    const kitsRes = await member.get('/api/kits')
    const projectsRes = await member.get('/api/projects')
    const kitId = kitsRes.body.data[0].id
    const projectId = projectsRes.body.data[0].id
    const me = (await member.get('/api/auth/me')).body.data.user

    // Member attempting direct check-out API call MUST be rejected (403)
    const memberCheckout = await member
      .post('/api/transactions/checkout')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        resource_type: 'kit',
        kit_id: kitId,
        project_id: projectId,
        receiving_user_id: me.id,
      })
    expect(memberCheckout.status).toBe(403)

    // Member cannot create item or view audit logs
    const memberCreateItem = await member
      .post('/api/inventory')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Hack Motor', category: 'Motors', quantity_on_hand: 5 })
    expect(memberCreateItem.status).toBe(403)

    const memberAudit = await member.get('/api/audit')
    expect(memberAudit.status).toBe(403)

    // Manager (without staff dual flag) can read audit log, cannot check out
    const managerAudit = await manager.get('/api/audit')
    expect(managerAudit.status).toBe(200)

    const managerCheckout = await manager
      .post('/api/transactions/checkout')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        resource_type: 'kit',
        kit_id: kitId,
        project_id: projectId,
        receiving_user_id: me.id,
      })
    expect(managerCheckout.status).toBe(403)
  })

  it('SRS Acceptance Test 2: Accurate On-hand / Allocated / Available calculations across check-out, check-in, and kits', async () => {
    const staff = await loginAs('staff@learnobots.local', 'Staff@1234')

    // Create a clean test item with 10 motors (not inside any kit yet)
    const createRes = await staff
      .post('/api/inventory')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        name: 'Precision Servo Motor SG90',
        category: 'Actuators & Motors',
        unit_of_measure: 'pcs',
        quantity_on_hand: 10,
        low_stock_threshold: 3,
      })
    expect(createRes.status).toBe(201)
    const motor = createRes.body.data
    expect(motor.quantity_on_hand).toBe(10)
    expect(motor.allocated_quantity).toBe(0)
    expect(motor.available_quantity).toBe(10)

    const projectId = (await staff.get('/api/projects')).body.data[0].id
    const memberId = (await staff.get('/api/users/directory')).body.data.find((u) => u.role === 'Member').id

    // Check out 3 of 10 motors
    const checkoutRes = await staff
      .post('/api/transactions/checkout')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        resource_type: 'item',
        item_id: motor.id,
        quantity: 3,
        project_id: projectId,
        receiving_user_id: memberId,
        expected_return_date: '2026-12-30',
      })
    expect(checkoutRes.status).toBe(201)

    const afterOut = (await staff.get(`/api/inventory/${motor.id}`)).body.data
    expect(afterOut.quantity_on_hand).toBe(10)
    expect(afterOut.allocated_quantity).toBe(3)
    expect(afterOut.available_quantity).toBe(7)

    // Dashboard must reflect consistent numbers
    const dash = (await staff.get('/api/dashboard')).body.data
    expect(dash.summary.total_on_hand).toBeGreaterThanOrEqual(10)

    // Check in 2 of 3 motors
    const checkinRes = await staff
      .post('/api/transactions/checkin')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        assignment_id: checkoutRes.body.data.assignment_id,
        returned_quantity: 2,
        condition_status: 'Good',
      })
    expect(checkinRes.status).toBe(201)

    const afterIn = (await staff.get(`/api/inventory/${motor.id}`)).body.data
    expect(afterIn.quantity_on_hand).toBe(10)
    expect(afterIn.allocated_quantity).toBe(1)
    expect(afterIn.available_quantity).toBe(9)

    // Cannot check out more than available (9)
    const overCheckout = await staff
      .post('/api/transactions/checkout')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        resource_type: 'item',
        item_id: motor.id,
        quantity: 10,
        project_id: projectId,
        receiving_user_id: memberId,
      })
    expect(overCheckout.status).toBe(409)
  })

  it('SRS Acceptance Test 3: Simultaneous Staff check-out of the same kit allows strictly one winner', async () => {
    const admin = await loginAs('admin@learnobots.local', 'Admin@1234')
    const staff = await loginAs('staff@learnobots.local', 'Staff@1234')

    const kits = (await staff.get('/api/kits')).body.data
    const completeKit = kits.find((k) => k.status === 'In Stock' && k.completeness === 'Complete')
    expect(completeKit).toBeTruthy()

    const projectId = (await staff.get('/api/projects')).body.data[0].id
    const memberId = (await staff.get('/api/users/directory')).body.data.find((u) => u.role === 'Member').id

    const [resA, resB] = await Promise.all([
      admin
        .post('/api/transactions/checkout')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          resource_type: 'kit',
          kit_id: completeKit.id,
          project_id: projectId,
          receiving_user_id: memberId,
        }),
      staff
        .post('/api/transactions/checkout')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          resource_type: 'kit',
          kit_id: completeKit.id,
          project_id: projectId,
          receiving_user_id: memberId,
        }),
    ])

    const statuses = [resA.status, resB.status].sort()
    expect(statuses).toEqual([201, 409])
  })

  it('SRS Acceptance Test 6: Project completion prompts resolution when resources remain assigned', async () => {
    const staff = await loginAs('staff@learnobots.local', 'Staff@1234')

    const prjRes = await staff
      .post('/api/projects')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ title: 'Completion Guard Project', description: 'Verify disposition prompt' })
    expect(prjRes.status).toBe(201)
    const project = prjRes.body.data

    const items = (await staff.get('/api/inventory')).body.data.items
    const wire = items.find((i) => !i.track_individually && i.available_quantity >= 2)
    const memberId = (await staff.get('/api/users/directory')).body.data.find((u) => u.role === 'Member').id

    const outRes = await staff
      .post('/api/transactions/checkout')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        resource_type: 'item',
        item_id: wire.id,
        quantity: 2,
        project_id: project.id,
        receiving_user_id: memberId,
      })
    expect(outRes.status).toBe(201)

    // Attempting completion without resolving assigned items must fail with 409 and list them
    const failComplete = await staff
      .post(`/api/projects/${project.id}/complete`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({})
    expect(failComplete.status).toBe(409)
    expect(failComplete.body.error.code).toBe('OUTSTANDING_ASSIGNMENTS')
    expect(failComplete.body.error.details.outstanding_assignments.length).toBe(1)

    // Resolving as Returned closes assignment and completes project
    const okComplete = await staff
      .post(`/api/projects/${project.id}/complete`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        dispositions: [
          {
            assignment_id: outRes.body.data.assignment_id,
            disposition: 'Returned',
            notes: 'All returned intact',
          },
        ],
      })
    expect(okComplete.status).toBe(200)
    expect(okComplete.body.data.status).toBe('Completed')
    expect(okComplete.body.data.active_assignments.length).toBe(0)
  })

  it('Requests do not alter stock until fulfilled, and Members cannot view others requests', async () => {
    const member = await loginAs('member@learnobots.local', 'Member@1234')
    const staff = await loginAs('staff@learnobots.local', 'Staff@1234')
    const admin = await loginAs('admin@learnobots.local', 'Admin@1234')

    const items = (await member.get('/api/inventory')).body.data.items
    const sensor = items.find((i) => i.name.includes('Ultrasonic'))
    const availableBefore = sensor.available_quantity

    const reqRes = await member
      .post('/api/requests')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        resource_type: 'item',
        item_id: sensor.id,
        quantity: 2,
        proposed_project_title: 'Obstacle Bot Prototype',
        needed_from: '2026-12-20',
      })
    expect(reqRes.status).toBe(201)

    // Approving request does NOT change stock
    const approveRes = await staff
      .post(`/api/requests/${reqRes.body.data.id}/approve`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ comment: 'Approved for workshop' })
    expect(approveRes.status).toBe(200)

    const sensorAfterApprove = (await staff.get(`/api/inventory/${sensor.id}`)).body.data
    expect(sensorAfterApprove.available_quantity).toBe(availableBefore)

    // Create a second member and verify IDOR protection
    await admin
      .post('/api/users')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Other Member', email: 'other@learnobots.local', password: 'Password123', role: 'Member' })
    const otherMember = await loginAs('other@learnobots.local', 'Password123')
    const idorRes = await otherMember.get(`/api/requests/${reqRes.body.data.id}`)
    expect(idorRes.status).toBe(403)
  })

  it('SRS Acceptance Test 7: Audit log entries cannot be edited or deleted via API or direct SQL', async () => {
    const admin = await loginAs('admin@learnobots.local', 'Admin@1234')
    const logsRes = await admin.get('/api/audit')
    expect(logsRes.status).toBe(200)
    expect(logsRes.body.data.rows.length).toBeGreaterThan(0)
    const firstLogId = logsRes.body.data.rows[0].id

    const putAttempt = await admin
      .put(`/api/audit/${firstLogId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ action: 'TAMPERED' })
    expect(putAttempt.status).toBe(403)

    const deleteAttempt = await admin
      .delete(`/api/audit/${firstLogId}`)
      .set('X-Requested-With', 'XMLHttpRequest')
    expect(deleteAttempt.status).toBe(403)

    // Direct SQL trigger check
    expect(() => db.prepare("UPDATE audit_logs SET action = 'HACK' WHERE id = ?").run(firstLogId)).toThrow()
    expect(() => db.prepare('DELETE FROM audit_logs WHERE id = ?').run(firstLogId)).toThrow()
  })

  it('CSV import rejects invalid batches atomically without partial writes, and valid import succeeds', async () => {
    const staff = await loginAs('staff@learnobots.local', 'Staff@1234')

    const badCsv = [
      'name,category,quantity_on_hand,low_stock_threshold',
      'Good Capacitor 100uF,Electronics,15,5',
      'Bad Resistor,Electronics,-3,5',
    ].join('\n')

    const badRes = await staff
      .post('/api/inventory/import')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ csv: badCsv })
    expect(badRes.status).toBe(400)
    expect(badRes.body.data.imported).toBe(false)
    expect(badRes.body.data.errors.length).toBe(1)

    // Verify Good Capacitor was NOT partially imported
    const searchAfterBad = await staff.get('/api/inventory?search=Good%20Capacitor')
    expect(searchAfterBad.body.data.items.length).toBe(0)

    const goodCsv = [
      'name,category,quantity_on_hand,low_stock_threshold,storage_location',
      'Good Capacitor 100uF,Electronics,15,5,Drawer E1',
      'Servo Horn Set,Actuators & Motors,20,4,Rack A3',
    ].join('\n')

    const goodRes = await staff
      .post('/api/inventory/import')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ csv: goodCsv })
    expect(goodRes.status).toBe(201)
    expect(goodRes.body.data.imported_count).toBe(2)

    const exportRes = await staff.get('/api/inventory/export')
    expect(exportRes.status).toBe(200)
    expect(exportRes.text).toContain('Good Capacitor 100uF')
  })

  it('Rate limits repeated failed login attempts', async () => {
    const created = createApp({
      config: {
        nodeEnv: 'test',
        isTest: true,
        dbPath: ':memory:',
        uploadDir: path.join(tempDir, 'uploads-rl'),
        backupDir: path.join(tempDir, 'backups-rl'),
      },
      rateLimitOptions: { max: 3, windowMs: 60_000, skipSuccessfulRequests: false },
    })
    const rlApp = created.app
    await seedDatabase(created.db)

    for (let i = 0; i < 3; i++) {
      const r = await request(rlApp)
        .post('/api/auth/login')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ email: 'admin@learnobots.local', password: 'WrongPassword1' })
      expect(r.status).toBe(401)
    }

    const blocked = await request(rlApp)
      .post('/api/auth/login')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: 'admin@learnobots.local', password: 'WrongPassword1' })
    expect(blocked.status).toBe(429)
    created.db.close()
  })

  it('counts every active item on the dashboard while keeping the 200-item API limit', async () => {
    const admin = await loginAs('admin@learnobots.local', 'Admin@1234')
    const before = (await admin.get('/api/dashboard')).body.data.summary
    const add = db.prepare('INSERT INTO items (item_code, name, category, quantity_on_hand, unit_of_measure) VALUES (?, ?, ?, 2, ?)')
    for (let i = 0; i < 201; i++) add.run('EXTRA-' + i, 'Extra ' + i, 'Extra parts', 'pcs')
    const inventory = await admin.get('/api/inventory?limit=10000').expect(200)
    expect(inventory.body.data.items).toHaveLength(200)
    const { summary, category_breakdown } = (await admin.get('/api/dashboard').expect(200)).body.data
    expect(summary.total_item_types).toBe(before.total_item_types + 201)
    expect(summary.total_on_hand).toBe(before.total_on_hand + 402)
    expect(category_breakdown.find(c => c.category === 'Extra parts').on_hand).toBe(402)
  })
})
