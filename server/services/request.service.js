import { nextCode, withImmediateTransaction } from '../db/connection.js'
import { recordAudit } from './audit.service.js'
import { computeItemStock } from './inventory.service.js'
import {
  AppError,
  optionalIsoDate,
  optionalString,
  requireEnum,
  requireInt,
  requireString,
} from '../utils/validation.js'

export function listRequests(db, user, filters = {}) {
  const conditions = []
  const params = []

  // Members can only view their own requests
  if (user.role === 'Member') {
    conditions.push('r.requester_id = ?')
    params.push(user.id)
  } else if (filters.requesterId) {
    conditions.push('r.requester_id = ?')
    params.push(Number(filters.requesterId))
  }

  if (filters.status && filters.status !== 'All') {
    conditions.push('r.status = ?')
    params.push(filters.status)
  }

  if (filters.search) {
    conditions.push('(r.request_code LIKE ? OR req_u.name LIKE ? OR i.name LIKE ? OR k.name LIKE ? OR p.title LIKE ? OR r.proposed_project_title LIKE ?)')
    const like = `%${filters.search.trim()}%`
    params.push(like, like, like, like, like, like)
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const rows = db.prepare(`
    SELECT
      r.*,
      req_u.name AS requester_name, req_u.email AS requester_email, req_u.role AS requester_role,
      dec_u.name AS decision_by_name,
      p.project_code, p.title AS project_title,
      i.item_code, i.name AS item_name, i.unit_of_measure, i.track_individually,
      k.kit_code, k.name AS kit_name, k.status AS kit_status
    FROM requests r
    JOIN users req_u ON req_u.id = r.requester_id
    LEFT JOIN users dec_u ON dec_u.id = r.decision_by
    LEFT JOIN projects p ON p.id = r.project_id
    LEFT JOIN items i ON i.id = r.item_id
    LEFT JOIN kits k ON k.id = r.kit_id
    ${whereClause}
    ORDER BY CASE WHEN r.status = 'Pending' THEN 0 WHEN r.status = 'Approved' THEN 1 ELSE 2 END, r.id DESC
  `).all(...params)

  return rows.map((r) => {
    let availableQuantity = null
    if (r.resource_type === 'item' && r.item_id) {
      const itemRow = db.prepare('SELECT * FROM items WHERE id = ?').get(r.item_id)
      availableQuantity = itemRow ? computeItemStock(db, itemRow).available_quantity : 0
    } else if (r.resource_type === 'kit' && r.kit_id) {
      availableQuantity = r.kit_status === 'In Stock' ? 1 : 0
    }
    return { ...r, available_quantity: availableQuantity }
  })
}

export function getRequestDetail(db, requestId, user) {
  const row = db.prepare(`
    SELECT
      r.*,
      req_u.name AS requester_name, req_u.email AS requester_email, req_u.role AS requester_role,
      dec_u.name AS decision_by_name,
      p.project_code, p.title AS project_title,
      i.item_code, i.name AS item_name, i.unit_of_measure, i.track_individually,
      k.kit_code, k.name AS kit_name, k.status AS kit_status,
      t.transaction_ref AS fulfilled_transaction_ref
    FROM requests r
    JOIN users req_u ON req_u.id = r.requester_id
    LEFT JOIN users dec_u ON dec_u.id = r.decision_by
    LEFT JOIN projects p ON p.id = r.project_id
    LEFT JOIN items i ON i.id = r.item_id
    LEFT JOIN kits k ON k.id = r.kit_id
    LEFT JOIN transactions t ON t.id = r.fulfilled_transaction_id
    WHERE r.id = ? OR r.request_code = ?
  `).get(Number(requestId) || -1, String(requestId))

  if (!row) {
    throw new AppError(404, 'Request not found.', 'NOT_FOUND')
  }

  if (user.role === 'Member' && row.requester_id !== user.id) {
    throw new AppError(403, 'You can only view your own requests.', 'FORBIDDEN')
  }

  let availableQuantity = null
  if (row.resource_type === 'item' && row.item_id) {
    const itemRow = db.prepare('SELECT * FROM items WHERE id = ?').get(row.item_id)
    availableQuantity = itemRow ? computeItemStock(db, itemRow).available_quantity : 0
  } else if (row.resource_type === 'kit' && row.kit_id) {
    availableQuantity = row.kit_status === 'In Stock' ? 1 : 0
  }

  return { ...row, available_quantity: availableQuantity }
}

export function createRequest(db, payload, actor, ipAddress = '') {
  const resourceType = requireEnum(payload.resource_type, 'Resource type', ['item', 'kit'])
  const quantity = resourceType === 'kit' ? 1 : requireInt(payload.quantity, 'Quantity', { min: 1, max: 10000 })
  const neededFrom = optionalIsoDate(payload.needed_from, 'Needed from date')
  if (!neededFrom) {
    throw new AppError(400, 'Needed from date is required.', 'VALIDATION_ERROR')
  }
  const neededUntil = optionalIsoDate(payload.needed_until, 'Needed until date')
  if (neededUntil && neededUntil < neededFrom) {
    throw new AppError(400, 'Needed until date cannot be earlier than needed from date.', 'VALIDATION_ERROR')
  }

  const purpose = optionalString(payload.purpose, 'Purpose / notes', { max: 1000 })
  const projectId = payload.project_id ? requireInt(payload.project_id, 'Project', { min: 1 }) : null
  const proposedProjectTitle = optionalString(payload.proposed_project_title, 'Proposed project title', { max: 160 })

  if (!projectId && !proposedProjectTitle) {
    throw new AppError(400, 'Select an existing project or enter a proposed project title.', 'VALIDATION_ERROR')
  }

  return withImmediateTransaction(db, () => {
    let itemId = null
    let kitId = null

    if (resourceType === 'item') {
      itemId = requireInt(payload.item_id, 'Item', { min: 1 })
      const item = db.prepare('SELECT id, is_archived, status FROM items WHERE id = ?').get(itemId)
      if (!item || item.is_archived || item.status === 'Retired') {
        throw new AppError(404, 'Requested inventory item is not available.', 'NOT_FOUND')
      }
    } else {
      kitId = requireInt(payload.kit_id, 'Kit', { min: 1 })
      const kit = db.prepare('SELECT id, status FROM kits WHERE id = ?').get(kitId)
      if (!kit || kit.status === 'Retired') {
        throw new AppError(404, 'Requested kit is not available.', 'NOT_FOUND')
      }
    }

    if (projectId) {
      const project = db.prepare("SELECT id, status FROM projects WHERE id = ? AND status = 'Active'").get(projectId)
      if (!project) {
        throw new AppError(400, 'Selected project must be active.', 'INVALID_PROJECT')
      }
    }

    const requestCode = nextCode(db, 'requests', 'request_code', 'REQ')
    const res = db.prepare(`
      INSERT INTO requests (
        request_code, requester_id, resource_type, item_id, kit_id, quantity,
        project_id, proposed_project_title, needed_from, needed_until, purpose, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
    `).run(
      requestCode, actor.id, resourceType, itemId, kitId, quantity,
      projectId, proposedProjectTitle, neededFrom, neededUntil, purpose
    )

    recordAudit(db, {
      actor,
      action: 'REQUEST_CREATED',
      entityType: 'request',
      entityId: requestCode,
      quantity,
      projectId,
      newValues: { resource_type: resourceType, item_id: itemId, kit_id: kitId, needed_from: neededFrom },
      ipAddress,
    })

    return getRequestDetail(db, Number(res.lastInsertRowid), actor)
  })
}

export function decideRequest(db, requestId, decision, comment, actor, ipAddress = '') {
  const status = requireEnum(decision, 'Decision', ['Approved', 'Declined'])
  const cleanComment = optionalString(comment, 'Decision comment', { max: 1000 })

  return withImmediateTransaction(db, () => {
    const reqRow = db.prepare('SELECT * FROM requests WHERE id = ?').get(Number(requestId))
    if (!reqRow) {
      throw new AppError(404, 'Request not found.', 'NOT_FOUND')
    }
    if (reqRow.status !== 'Pending') {
      throw new AppError(409, `Cannot ${status.toLowerCase()} a request that is already "${reqRow.status}".`, 'INVALID_STATE')
    }

    // Critical SRS rule: approving does NOT modify stock!
    // Check availability only to inform/prevent approving impossible quantities if desired, or let staff see availability.
    db.prepare(`
      UPDATE requests
      SET status = ?, decision_by = ?, decision_at = datetime('now'), decision_comment = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(status, actor.id, cleanComment, reqRow.id)

    recordAudit(db, {
      actor,
      action: status === 'Approved' ? 'REQUEST_APPROVED' : 'REQUEST_DECLINED',
      entityType: 'request',
      entityId: reqRow.request_code,
      quantity: reqRow.quantity,
      projectId: reqRow.project_id,
      authorizingUserId: actor.id,
      previousValues: { status: 'Pending' },
      newValues: { status, comment: cleanComment },
      ipAddress,
    })

    return getRequestDetail(db, reqRow.id, actor)
  })
}

export function cancelRequest(db, requestId, actor, ipAddress = '') {
  return withImmediateTransaction(db, () => {
    const reqRow = db.prepare('SELECT * FROM requests WHERE id = ?').get(Number(requestId))
    if (!reqRow) {
      throw new AppError(404, 'Request not found.', 'NOT_FOUND')
    }
    if (reqRow.requester_id !== actor.id && !actor.has_staff_privileges) {
      throw new AppError(403, 'You can only cancel your own requests.', 'FORBIDDEN')
    }
    if (reqRow.status !== 'Pending') {
      throw new AppError(409, `Only Pending requests can be cancelled (current status: ${reqRow.status}).`, 'INVALID_STATE')
    }

    db.prepare("UPDATE requests SET status = 'Cancelled', updated_at = datetime('now') WHERE id = ?").run(reqRow.id)

    recordAudit(db, {
      actor,
      action: 'REQUEST_CANCELLED',
      entityType: 'request',
      entityId: reqRow.request_code,
      quantity: reqRow.quantity,
      previousValues: { status: 'Pending' },
      newValues: { status: 'Cancelled' },
      ipAddress,
    })

    return getRequestDetail(db, reqRow.id, actor)
  })
}
