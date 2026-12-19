import { nextCode, withImmediateTransaction } from '../db/connection.js'
import { recordAudit } from './audit.service.js'
import { syncKitIncompleteStatus } from './kit.service.js'
import {
  AppError,
  optionalIsoDate,
  optionalString,
  requireEnum,
  requireInt,
  requireString,
} from '../utils/validation.js'

export function listProjects(db, filters = {}) {
  const conditions = []
  const params = []

  if (filters.status && filters.status !== 'All') {
    conditions.push('p.status = ?')
    params.push(requireEnum(filters.status, 'Project status', ['Active', 'Completed']))
  }
  if (filters.search) {
    conditions.push('(p.title LIKE ? OR p.project_code LIKE ? OR p.description LIKE ?)')
    const like = `%${filters.search.trim()}%`
    params.push(like, like, like)
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const projects = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) AS member_count,
      (SELECT COUNT(*) FROM assignments a WHERE a.project_id = p.id AND a.status = 'Active') AS active_assignment_count,
      (SELECT COUNT(*) FROM assignments a WHERE a.project_id = p.id AND a.status = 'Active' AND a.expected_return_date IS NOT NULL AND date(a.expected_return_date) < date('now')) AS overdue_count
    FROM projects p
    ${whereClause}
    ORDER BY CASE WHEN p.status = 'Active' THEN 0 ELSE 1 END, p.id DESC
  `).all(...params)

  return projects
}

export function getProjectDetail(db, idOrCode) {
  const project = db.prepare('SELECT * FROM projects WHERE id = ? OR project_code = ?').get(
    Number(idOrCode) || -1,
    String(idOrCode)
  )
  if (!project) {
    throw new AppError(404, 'Project not found.', 'NOT_FOUND')
  }

  const members = db.prepare(`
    SELECT pm.id, pm.user_id, pm.role_in_project, pm.assigned_at,
           u.user_code, u.name, u.email, u.role, u.status
    FROM project_members pm
    JOIN users u ON u.id = pm.user_id
    WHERE pm.project_id = ?
    ORDER BY u.name ASC
  `).all(project.id)

  const assignments = db.prepare(`
    SELECT
      a.*,
      (a.quantity_assigned - a.quantity_returned - a.quantity_consumed_or_lost) AS quantity_outstanding,
      CASE
        WHEN a.status = 'Active' AND a.expected_return_date IS NOT NULL AND date(a.expected_return_date) < date('now')
        THEN 1 ELSE 0
      END AS is_overdue,
      u.name AS responsible_user_name,
      u.email AS responsible_user_email,
      staff.name AS checked_out_by_name,
      i.item_code, i.name AS item_name, i.unit_of_measure,
      un.unit_code,
      k.kit_code, k.name AS kit_name
    FROM assignments a
    JOIN users u ON u.id = a.responsible_user_id
    JOIN users staff ON staff.id = a.checked_out_by
    LEFT JOIN items i ON i.id = a.item_id
    LEFT JOIN units un ON un.id = a.unit_id
    LEFT JOIN kits k ON k.id = a.kit_id
    WHERE a.project_id = ?
    ORDER BY CASE WHEN a.status = 'Active' THEN 0 ELSE 1 END, a.id DESC
  `).all(project.id)

  const transactions = db.prepare(`
    SELECT t.*, staff.name AS staff_user_name, recv.name AS receiving_user_name,
           i.name AS item_name, k.name AS kit_name, un.unit_code
    FROM transactions t
    LEFT JOIN users staff ON staff.id = t.staff_user_id
    LEFT JOIN users recv ON recv.id = t.receiving_user_id
    LEFT JOIN items i ON i.id = t.item_id
    LEFT JOIN kits k ON k.id = t.kit_id
    LEFT JOIN units un ON un.id = t.unit_id
    WHERE t.project_id = ?
    ORDER BY t.id DESC
    LIMIT 60
  `).all(project.id)

  return {
    ...project,
    members,
    assignments,
    active_assignments: assignments.filter((a) => a.status === 'Active'),
    transactions,
  }
}

export function createProject(db, payload, actor, ipAddress = '') {
  const title = requireString(payload.title, 'Project title', { min: 2, max: 160 })
  const description = optionalString(payload.description, 'Description', { max: 2000 })
  const startDate = optionalIsoDate(payload.start_date, 'Start date')
  const endDate = optionalIsoDate(payload.end_date, 'End date')
  const memberIds = Array.isArray(payload.member_ids) ? payload.member_ids : []

  if (startDate && endDate && endDate < startDate) {
    throw new AppError(400, 'End date cannot be earlier than start date.', 'VALIDATION_ERROR')
  }

  return withImmediateTransaction(db, () => {
    const projectCode = nextCode(db, 'projects', 'project_code', 'PRJ')
    const res = db.prepare(`
      INSERT INTO projects (project_code, title, description, status, start_date, end_date, created_by)
      VALUES (?, ?, ?, 'Active', ?, ?, ?)
    `).run(projectCode, title, description, startDate, endDate, actor.id)
    const projectId = Number(res.lastInsertRowid)

    syncMembersInternal(db, projectId, memberIds)

    recordAudit(db, {
      actor,
      action: 'PROJECT_CREATED',
      entityType: 'project',
      entityId: projectCode,
      projectId,
      newValues: { title, member_count: memberIds.length },
      ipAddress,
    })

    return getProjectDetail(db, projectId)
  })
}

export function updateProject(db, projectId, payload, actor, ipAddress = '') {
  return withImmediateTransaction(db, () => {
    const existing = db.prepare('SELECT * FROM projects WHERE id = ?').get(Number(projectId))
    if (!existing) {
      throw new AppError(404, 'Project not found.', 'NOT_FOUND')
    }

    const title = payload.title !== undefined ? requireString(payload.title, 'Project title', { min: 2, max: 160 }) : existing.title
    const description = payload.description !== undefined ? optionalString(payload.description, 'Description', { max: 2000 }) : existing.description
    const startDate = payload.start_date !== undefined ? optionalIsoDate(payload.start_date, 'Start date') : existing.start_date
    const endDate = payload.end_date !== undefined ? optionalIsoDate(payload.end_date, 'End date') : existing.end_date

    if (startDate && endDate && endDate < startDate) {
      throw new AppError(400, 'End date cannot be earlier than start date.', 'VALIDATION_ERROR')
    }

    if (payload.status === 'Completed' && existing.status !== 'Completed') {
      throw new AppError(400, 'Use the project completion endpoint to resolve assigned resources before marking Completed.', 'USE_COMPLETE_ENDPOINT')
    }

    const status = payload.status !== undefined ? requireEnum(payload.status, 'Status', ['Active', 'Completed']) : existing.status

    db.prepare(`
      UPDATE projects
      SET title = ?, description = ?, start_date = ?, end_date = ?, status = ?,
          completed_at = CASE WHEN ? = 'Active' THEN NULL ELSE completed_at END,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(title, description, startDate, endDate, status, status, existing.id)

    if (Array.isArray(payload.member_ids)) {
      syncMembersInternal(db, existing.id, payload.member_ids)
    }

    recordAudit(db, {
      actor,
      action: 'PROJECT_UPDATED',
      entityType: 'project',
      entityId: existing.project_code,
      projectId: existing.id,
      previousValues: { title: existing.title, status: existing.status },
      newValues: { title, status },
      ipAddress,
    })

    return getProjectDetail(db, existing.id)
  })
}

function syncMembersInternal(db, projectId, memberEntries) {
  db.prepare('DELETE FROM project_members WHERE project_id = ?').run(projectId)
  const seen = new Set()
  for (const entry of memberEntries) {
    const userId = typeof entry === 'object' ? requireInt(entry.user_id, 'Member user ID', { min: 1 }) : requireInt(entry, 'Member user ID', { min: 1 })
    const roleInProject = typeof entry === 'object' && entry.role_in_project
      ? requireString(entry.role_in_project, 'Project role', { min: 1, max: 80 })
      : 'Member'

    if (seen.has(userId)) continue
    seen.add(userId)

    const user = db.prepare("SELECT id, status FROM users WHERE id = ? AND status = 'active'").get(userId)
    if (!user) {
      throw new AppError(400, `User #${userId} is not an active registered Learn O Bots user.`, 'INVALID_PROJECT_MEMBER')
    }

    db.prepare('INSERT INTO project_members (project_id, user_id, role_in_project) VALUES (?, ?, ?)').run(
      projectId,
      userId,
      roleInProject
    )
  }
}

export function completeProject(db, projectId, payload, actor, ipAddress = '') {
  return withImmediateTransaction(db, () => {
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(Number(projectId))
    if (!project) {
      throw new AppError(404, 'Project not found.', 'NOT_FOUND')
    }
    if (project.status === 'Completed') {
      return getProjectDetail(db, project.id)
    }

    const activeAssignments = db.prepare(`
      SELECT a.*,
        (a.quantity_assigned - a.quantity_returned - a.quantity_consumed_or_lost) AS quantity_outstanding,
        i.item_code, i.name AS item_name,
        un.unit_code,
        k.kit_code, k.name AS kit_name,
        u.name AS responsible_user_name
      FROM assignments a
      JOIN users u ON u.id = a.responsible_user_id
      LEFT JOIN items i ON i.id = a.item_id
      LEFT JOIN units un ON un.id = a.unit_id
      LEFT JOIN kits k ON k.id = a.kit_id
      WHERE a.project_id = ? AND a.status = 'Active'
      ORDER BY a.id ASC
    `).all(project.id)

    const dispositions = Array.isArray(payload?.dispositions) ? payload.dispositions : []

    if (activeAssignments.length > 0 && dispositions.length === 0) {
      throw new AppError(
        409,
        'Project still has assigned resources. Please resolve each resource before marking Completed.',
        'OUTSTANDING_ASSIGNMENTS',
        { outstanding_assignments: activeAssignments }
      )
    }

    const dispMap = new Map(dispositions.map((d) => [Number(d.assignment_id), d]))
    const missingResolution = activeAssignments.filter((a) => !dispMap.has(a.id))
    if (missingResolution.length > 0) {
      throw new AppError(
        409,
        'Every remaining assigned kit and item must have a disposition before completing the project.',
        'OUTSTANDING_ASSIGNMENTS',
        { outstanding_assignments: missingResolution }
      )
    }

    for (const assign of activeAssignments) {
      const disp = dispMap.get(assign.id)
      const outcome = requireEnum(disp.disposition, 'Disposition', ['Returned', 'Consumed', 'Lost', 'Retained'])
      const notes = optionalString(disp.notes, 'Disposition notes', { max: 500 })
      const outstanding = assign.quantity_outstanding

      if (outcome === 'Returned') {
        db.prepare(`
          UPDATE assignments
          SET quantity_returned = quantity_returned + ?, status = 'Returned', returned_at = datetime('now'),
              notes = CASE WHEN ? != '' THEN ? ELSE notes END, updated_at = datetime('now')
          WHERE id = ?
        `).run(outstanding, notes, notes, assign.id)

        if (assign.resource_type === 'unit' && assign.unit_id) {
          db.prepare("UPDATE units SET status = 'In Stock', updated_at = datetime('now') WHERE id = ?").run(assign.unit_id)
        } else if (assign.resource_type === 'kit' && assign.kit_id) {
          db.prepare("UPDATE kits SET status = 'In Stock', updated_at = datetime('now') WHERE id = ?").run(assign.kit_id)
          syncKitIncompleteStatus(db, assign.kit_id)
        }
      } else if (outcome === 'Consumed' || outcome === 'Lost') {
        db.prepare(`
          UPDATE assignments
          SET quantity_consumed_or_lost = quantity_consumed_or_lost + ?, status = ?, returned_at = datetime('now'),
              notes = CASE WHEN ? != '' THEN ? ELSE notes END, updated_at = datetime('now')
          WHERE id = ?
        `).run(outstanding, outcome, notes, notes, assign.id)

        if (assign.resource_type === 'item' && assign.item_id) {
          db.prepare("UPDATE items SET quantity_on_hand = MAX(0, quantity_on_hand - ?), updated_at = datetime('now') WHERE id = ?").run(
            outstanding,
            assign.item_id
          )
        } else if (assign.resource_type === 'unit' && assign.unit_id) {
          const unitRow = db.prepare('SELECT item_id FROM units WHERE id = ?').get(assign.unit_id)
          const unitStatus = outcome === 'Lost' ? 'Lost/Damaged' : 'Retired'
          db.prepare("UPDATE units SET status = ?, updated_at = datetime('now') WHERE id = ?").run(unitStatus, assign.unit_id)
          if (outcome === 'Consumed' && unitRow) {
            db.prepare("UPDATE items SET quantity_on_hand = MAX(0, quantity_on_hand - 1), updated_at = datetime('now') WHERE id = ?").run(unitRow.item_id)
          }
        } else if (assign.resource_type === 'kit' && assign.kit_id) {
          db.prepare("UPDATE kits SET status = 'Retired', notes = ?, updated_at = datetime('now') WHERE id = ?").run(
            `Project ${project.project_code} completion: ${outcome}. ${notes}`,
            assign.kit_id
          )
          // Also deduct kit contents from inventory on hand since kit was lost/consumed
          const contents = db.prepare('SELECT item_id, quantity FROM kit_contents WHERE kit_id = ?').all(assign.kit_id)
          for (const c of contents) {
            db.prepare("UPDATE items SET quantity_on_hand = MAX(0, quantity_on_hand - ?), updated_at = datetime('now') WHERE id = ?").run(c.quantity, c.item_id)
          }
          db.prepare("UPDATE units SET status = ?, kit_id = NULL, updated_at = datetime('now') WHERE kit_id = ?").run(
            outcome === 'Lost' ? 'Lost/Damaged' : 'Retired',
            assign.kit_id
          )
          db.prepare('DELETE FROM kit_contents WHERE kit_id = ?').run(assign.kit_id)
        }
      } else if (outcome === 'Retained') {
        // Retained by project/team: assignment marked Retained, stock remains allocated/checked-out or accounted for
        // Note: if retained permanently, it remains out of available stock until returned later or written off;
        // wait: keeping status = 'Retained' while closing Active allows project completion, so let's keep a retained count or keep status='Retained'
        // Wait: if someone retains an item/kit, should it stay unavailable in inventory?
        // Yes! Let's ensure 'Retained' keeps the unit/kit in 'In Project' (or for bulk item, deducts or keeps allocated).
        // Actually, for clarity & consistency: if retained permanently by the project, mark assignment 'Retained' and keep unit/kit status 'In Project' or deduct from store stock if consumed/transferred. Let's mark assignment 'Retained' and keep kit/unit 'In Project' (still in project custody) OR if bulk item, keep it accounted for!
        // Let's check computeItemStock: computeItemStock checked `status = 'Active'`. If we include `'Active', 'Retained'` in `allocated_to_projects` for bulk items, then retained items stay allocated until returned! That's 100% consistent!
        db.prepare(`
          UPDATE assignments
          SET status = 'Retained', notes = CASE WHEN ? != '' THEN ? ELSE notes END, updated_at = datetime('now')
          WHERE id = ?
        `).run(notes, notes, assign.id)
      }

      const txnRef = nextCode(db, 'transactions', 'transaction_ref', 'TXN', 5)
      db.prepare(`
        INSERT INTO transactions (
          transaction_ref, type, resource_type, item_id, unit_id, kit_id,
          assignment_id, project_id, quantity, receiving_user_id, staff_user_id,
          condition_status, reason, notes
        ) VALUES (?, 'project_disposition', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        txnRef,
        assign.resource_type,
        assign.item_id,
        assign.unit_id,
        assign.kit_id,
        assign.id,
        project.id,
        outstanding,
        assign.responsible_user_id,
        actor.id,
        outcome,
        `Project ${project.project_code} completed`,
        notes
      )
    }

    db.prepare(`
      UPDATE projects
      SET status = 'Completed', completed_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `).run(project.id)

    recordAudit(db, {
      actor,
      action: 'PROJECT_COMPLETED',
      entityType: 'project',
      entityId: project.project_code,
      projectId: project.id,
      previousValues: { status: project.status },
      newValues: { status: 'Completed', resolved_assignments: activeAssignments.length },
      ipAddress,
    })

    return getProjectDetail(db, project.id)
  })
}
