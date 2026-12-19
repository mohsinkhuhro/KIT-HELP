import { nextCode, withImmediateTransaction } from '../db/connection.js'
import { recordAudit } from './audit.service.js'
import { computeItemStock } from './inventory.service.js'
import { computeKitCompleteness, syncKitIncompleteStatus } from './kit.service.js'
import {
  AppError,
  optionalIsoDate,
  optionalString,
  requireEnum,
  requireInt,
} from '../utils/validation.js'

export function checkoutResource(db, payload, actor, ipAddress = '') {
  const resourceType = requireEnum(payload.resource_type, 'Resource type', ['item', 'unit', 'kit'])
  const projectId = requireInt(payload.project_id, 'Project', { min: 1 })
  const receivingUserId = requireInt(payload.receiving_user_id, 'Receiving person', { min: 1 })
  const expectedReturnDate = optionalIsoDate(payload.expected_return_date, 'Expected return date')
  const requestId = payload.request_id ? requireInt(payload.request_id, 'Request ID', { min: 1 }) : null
  const notes = optionalString(payload.notes, 'Notes', { max: 1000 })

  return withImmediateTransaction(db, () => {
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId)
    if (!project) {
      throw new AppError(404, 'Selected project not found.', 'NOT_FOUND')
    }
    if (project.status !== 'Active') {
      throw new AppError(409, 'Cannot check out resources to a completed project.', 'PROJECT_COMPLETED')
    }

    const receiver = db.prepare('SELECT id, name, status FROM users WHERE id = ?').get(receivingUserId)
    if (!receiver || receiver.status !== 'active') {
      throw new AppError(400, 'Receiving person must be an active registered user.', 'INVALID_RECEIVER')
    }

    let linkedRequest = null
    if (requestId) {
      linkedRequest = db.prepare('SELECT * FROM requests WHERE id = ?').get(requestId)
      if (!linkedRequest) {
        throw new AppError(404, 'Referenced request not found.', 'NOT_FOUND')
      }
      if (linkedRequest.status !== 'Approved') {
        throw new AppError(
          409,
          `Request ${linkedRequest.request_code} cannot be fulfilled because its status is "${linkedRequest.status}".`,
          'REQUEST_NOT_APPROVED'
        )
      }
    }

    let itemId = null
    let unitId = null
    let kitId = null
    let quantity = 1
    let entityCode = ''

    if (resourceType === 'item') {
      itemId = requireInt(payload.item_id, 'Inventory item', { min: 1 })
      quantity = requireInt(payload.quantity, 'Quantity', { min: 1, max: 100000 })
      const item = db.prepare('SELECT * FROM items WHERE id = ?').get(itemId)
      if (!item || item.is_archived || item.status === 'Retired') {
        throw new AppError(404, 'Active inventory item not found or is retired.', 'RESOURCE_UNAVAILABLE')
      }
      if (item.track_individually) {
        throw new AppError(
          400,
          'This item is individually tracked. Please select a specific physical unit to check out.',
          'INDIVIDUAL_TRACKING_REQUIRED'
        )
      }
      const stock = computeItemStock(db, item)
      if (stock.available_quantity < quantity) {
        throw new AppError(
          409,
          `Insufficient available stock for "${item.name}". Available: ${stock.available_quantity}, Requested: ${quantity}.`,
          'INSUFFICIENT_AVAILABLE_STOCK'
        )
      }
      entityCode = item.item_code
    } else if (resourceType === 'unit') {
      unitId = requireInt(payload.unit_id, 'Physical unit', { min: 1 })
      const unit = db.prepare(`
        SELECT u.*, i.is_archived AS item_archived, i.name AS item_name
        FROM units u
        JOIN items i ON i.id = u.item_id
        WHERE u.id = ?
      `).get(unitId)

      if (!unit || unit.item_archived) {
        throw new AppError(404, 'Physical unit not found.', 'NOT_FOUND')
      }
      if (unit.kit_id) {
        throw new AppError(409, `Unit ${unit.unit_code} is allocated inside Kit #${unit.kit_id}. Check out the kit instead.`, 'UNIT_IN_KIT')
      }
      if (unit.status !== 'In Stock') {
        throw new AppError(
          409,
          `Unit ${unit.unit_code} cannot be checked out because its status is "${unit.status}".`,
          'UNIT_UNAVAILABLE'
        )
      }

      const activeAssign = db.prepare("SELECT id FROM assignments WHERE unit_id = ? AND status = 'Active'").get(unit.id)
      if (activeAssign) {
        throw new AppError(409, `Unit ${unit.unit_code} is already checked out.`, 'ALREADY_CHECKED_OUT')
      }

      itemId = unit.item_id
      quantity = 1
      entityCode = unit.unit_code
      db.prepare("UPDATE units SET status = 'In Project', updated_at = datetime('now') WHERE id = ?").run(unit.id)
    } else if (resourceType === 'kit') {
      kitId = requireInt(payload.kit_id, 'Kit', { min: 1 })
      const kit = db.prepare('SELECT * FROM kits WHERE id = ?').get(kitId)
      if (!kit) {
        throw new AppError(404, 'Kit not found.', 'NOT_FOUND')
      }
      if (kit.status === 'Retired' || kit.status === 'Under Repair') {
        throw new AppError(409, `Kit ${kit.kit_code} cannot be checked out while status is "${kit.status}".`, 'KIT_UNAVAILABLE')
      }
      if (kit.status === 'In Project') {
        throw new AppError(409, `Kit ${kit.kit_code} is already checked out to a project.`, 'ALREADY_CHECKED_OUT')
      }

      const activeAssign = db.prepare("SELECT id FROM assignments WHERE kit_id = ? AND status = 'Active'").get(kit.id)
      if (activeAssign) {
        throw new AppError(409, `Kit ${kit.kit_code} is already checked out.`, 'ALREADY_CHECKED_OUT')
      }

      const comp = computeKitCompleteness(db, kit)
      const allowIncompleteSetting = db.prepare("SELECT value FROM app_settings WHERE key = 'allow_incomplete_kit_checkout'").get()
      const allowIncomplete = allowIncompleteSetting?.value === 'true'

      if (comp.completeness === 'Missing Parts' && !allowIncomplete) {
        throw new AppError(
          409,
          `Kit ${kit.kit_code} is incomplete (${comp.missing_parts.length} missing part type(s)). Restock missing parts before check-out.`,
          'KIT_INCOMPLETE',
          { missing_parts: comp.missing_parts }
        )
      }

      quantity = 1
      entityCode = kit.kit_code
      db.prepare("UPDATE kits SET status = 'In Project', updated_at = datetime('now') WHERE id = ?").run(kit.id)
    }

    const assignmentCode = nextCode(db, 'assignments', 'assignment_code', 'ASN')
    const assignRes = db.prepare(`
      INSERT INTO assignments (
        assignment_code, project_id, resource_type, item_id, unit_id, kit_id,
        quantity_assigned, responsible_user_id, checked_out_by, expected_return_date,
        status, request_id, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?)
    `).run(
      assignmentCode, project.id, resourceType, itemId, unitId, kitId,
      quantity, receiver.id, actor.id, expectedReturnDate, requestId, notes
    )
    const assignmentId = Number(assignRes.lastInsertRowid)

    const txnRef = nextCode(db, 'transactions', 'transaction_ref', 'TXN', 5)
    const txnRes = db.prepare(`
      INSERT INTO transactions (
        transaction_ref, type, resource_type, item_id, unit_id, kit_id,
        assignment_id, project_id, request_id, quantity,
        receiving_user_id, staff_user_id, expected_return_date, notes
      ) VALUES (?, 'check_out', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      txnRef, resourceType, itemId, unitId, kitId,
      assignmentId, project.id, requestId, quantity,
      receiver.id, actor.id, expectedReturnDate, notes
    )
    const transactionId = Number(txnRes.lastInsertRowid)

    if (linkedRequest) {
      db.prepare(`
        UPDATE requests
        SET status = 'Fulfilled', fulfilled_transaction_id = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(transactionId, linkedRequest.id)

      recordAudit(db, {
        actor,
        action: 'REQUEST_FULFILLED',
        entityType: 'request',
        entityId: linkedRequest.request_code,
        quantity,
        projectId: project.id,
        authorizingUserId: actor.id,
        previousValues: { status: 'Approved' },
        newValues: { status: 'Fulfilled', transaction_ref: txnRef },
        ipAddress,
      })
    }

    recordAudit(db, {
      actor,
      action: 'CHECK_OUT',
      entityType: resourceType,
      entityId: entityCode,
      quantity,
      projectId: project.id,
      authorizingUserId: actor.id,
      newValues: {
        assignment_code: assignmentCode,
        transaction_ref: txnRef,
        receiving_user: receiver.name,
        expected_return_date: expectedReturnDate,
      },
      ipAddress,
    })

    return {
      assignment_id: assignmentId,
      assignment_code: assignmentCode,
      transaction_id: transactionId,
      transaction_ref: txnRef,
      resource_type: resourceType,
      quantity,
    }
  })
}

export function checkinResource(db, payload, actor, ipAddress = '') {
  const assignmentId = requireInt(payload.assignment_id, 'Assignment', { min: 1 })
  const conditionStatus = requireEnum(payload.condition_status || 'Good', 'Condition', [
    'Good',
    'Damaged',
    'Missing Parts',
    'Lost',
  ])
  const notes = optionalString(payload.notes, 'Notes', { max: 1000 })
  const missingParts = Array.isArray(payload.missing_parts) ? payload.missing_parts : []
  const damagedParts = Array.isArray(payload.damaged_parts) ? payload.damaged_parts : []

  return withImmediateTransaction(db, () => {
    const assign = db.prepare('SELECT * FROM assignments WHERE id = ?').get(assignmentId)
    if (!assign) {
      throw new AppError(404, 'Assignment record not found.', 'NOT_FOUND')
    }
    if (assign.status !== 'Active' && assign.status !== 'Retained') {
      throw new AppError(409, `Assignment ${assign.assignment_code} is already closed (${assign.status}).`, 'ASSIGNMENT_CLOSED')
    }

    const outstanding = assign.quantity_assigned - assign.quantity_returned - assign.quantity_consumed_or_lost
    if (outstanding <= 0) {
      throw new AppError(409, 'Nothing remains outstanding on this assignment.', 'NOTHING_TO_RETURN')
    }

    const returnedGoodQty = payload.returned_quantity !== undefined
      ? requireInt(payload.returned_quantity, 'Returned quantity', { min: 0, max: outstanding })
      : (conditionStatus === 'Lost' ? 0 : outstanding)
    const damagedQty = payload.damaged_quantity !== undefined
      ? requireInt(payload.damaged_quantity, 'Damaged quantity', { min: 0, max: outstanding })
      : 0
    const lostQty = payload.lost_quantity !== undefined
      ? requireInt(payload.lost_quantity, 'Lost quantity', { min: 0, max: outstanding })
      : (conditionStatus === 'Lost' ? outstanding : 0)

    const totalProcessed = returnedGoodQty + damagedQty + lostQty
    if (totalProcessed <= 0) {
      throw new AppError(400, 'Total returned, damaged, or lost quantity must be at least 1.', 'VALIDATION_ERROR')
    }
    if (totalProcessed > outstanding) {
      throw new AppError(
        400,
        `Cannot process ${totalProcessed} units when only ${outstanding} remain checked out.`,
        'EXCEEDS_OUTSTANDING'
      )
    }

    let entityCode = ''

    if (assign.resource_type === 'item') {
      const item = db.prepare('SELECT * FROM items WHERE id = ?').get(assign.item_id)
      entityCode = item.item_code

      // Good + Damaged count as returned from project; Damaged items move into repair_quantity
      const newReturned = assign.quantity_returned + returnedGoodQty + damagedQty
      const newConsumedLost = assign.quantity_consumed_or_lost + lostQty
      const remainingAfter = assign.quantity_assigned - newReturned - newConsumedLost
      const nextStatus = remainingAfter === 0 ? (newReturned > 0 ? 'Returned' : 'Lost') : assign.status

      db.prepare(`
        UPDATE assignments
        SET quantity_returned = ?, quantity_consumed_or_lost = ?, status = ?,
            returned_at = CASE WHEN ? = 0 THEN datetime('now') ELSE returned_at END,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(newReturned, newConsumedLost, nextStatus, remainingAfter, assign.id)

      if (damagedQty > 0) {
        db.prepare("UPDATE items SET repair_quantity = repair_quantity + ?, updated_at = datetime('now') WHERE id = ?").run(
          damagedQty,
          item.id
        )
      }
      if (lostQty > 0) {
        db.prepare("UPDATE items SET quantity_on_hand = MAX(0, quantity_on_hand - ?), updated_at = datetime('now') WHERE id = ?").run(
          lostQty,
          item.id
        )
      }
    } else if (assign.resource_type === 'unit') {
      const unit = db.prepare('SELECT * FROM units WHERE id = ?').get(assign.unit_id)
      entityCode = unit.unit_code

      let nextUnitStatus = 'In Stock'
      let nextAssignStatus = 'Returned'
      let returnedInc = 1
      let lostInc = 0

      if (conditionStatus === 'Damaged' || damagedQty > 0) {
        nextUnitStatus = 'Under Repair'
      } else if (conditionStatus === 'Lost' || lostQty > 0) {
        nextUnitStatus = 'Lost/Damaged'
        nextAssignStatus = 'Lost'
        returnedInc = 0
        lostInc = 1
      }

      db.prepare("UPDATE units SET status = ?, updated_at = datetime('now') WHERE id = ?").run(nextUnitStatus, unit.id)
      db.prepare(`
        UPDATE assignments
        SET quantity_returned = quantity_returned + ?, quantity_consumed_or_lost = quantity_consumed_or_lost + ?,
            status = ?, returned_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(returnedInc, lostInc, nextAssignStatus, assign.id)
    } else if (assign.resource_type === 'kit') {
      const kit = db.prepare('SELECT * FROM kits WHERE id = ?').get(assign.kit_id)
      entityCode = kit.kit_code

      // Apply missing parts reported during kit check-in
      for (const mp of missingParts) {
        const itemId = requireInt(mp.item_id, 'Missing part item', { min: 1 })
        const qty = requireInt(mp.quantity, 'Missing quantity', { min: 1, max: 10000 })
        const content = db.prepare('SELECT * FROM kit_contents WHERE kit_id = ? AND item_id = ?').get(kit.id, itemId)
        if (!content || content.quantity < qty) {
          throw new AppError(400, `Reported missing quantity (${qty}) exceeds kit contents for item #${itemId}.`, 'INVALID_QUANTITY')
        }
        const itemRow = db.prepare('SELECT * FROM items WHERE id = ?').get(itemId)
        if (itemRow?.track_individually) {
          const kitUnits = db.prepare('SELECT id FROM units WHERE kit_id = ? AND item_id = ? ORDER BY id DESC LIMIT ?').all(kit.id, itemId, qty)
          for (const u of kitUnits) {
            db.prepare("UPDATE units SET kit_id = NULL, status = 'Lost/Damaged', updated_at = datetime('now') WHERE id = ?").run(u.id)
          }
        } else {
          db.prepare("UPDATE items SET quantity_on_hand = MAX(0, quantity_on_hand - ?), updated_at = datetime('now') WHERE id = ?").run(qty, itemId)
        }
        const rem = content.quantity - qty
        if (rem === 0) {
          db.prepare('DELETE FROM kit_contents WHERE id = ?').run(content.id)
        } else {
          db.prepare('UPDATE kit_contents SET quantity = ? WHERE id = ?').run(rem, content.id)
        }
      }

      // Apply damaged parts reported during kit check-in
      for (const dp of damagedParts) {
        const itemId = requireInt(dp.item_id, 'Damaged part item', { min: 1 })
        const qty = requireInt(dp.quantity, 'Damaged quantity', { min: 1, max: 10000 })
        const content = db.prepare('SELECT * FROM kit_contents WHERE kit_id = ? AND item_id = ?').get(kit.id, itemId)
        if (!content || content.quantity < qty) {
          throw new AppError(400, `Reported damaged quantity (${qty}) exceeds kit contents for item #${itemId}.`, 'INVALID_QUANTITY')
        }
        const itemRow = db.prepare('SELECT * FROM items WHERE id = ?').get(itemId)
        if (itemRow?.track_individually) {
          const kitUnits = db.prepare('SELECT id FROM units WHERE kit_id = ? AND item_id = ? ORDER BY id DESC LIMIT ?').all(kit.id, itemId, qty)
          for (const u of kitUnits) {
            db.prepare("UPDATE units SET kit_id = NULL, status = 'Under Repair', updated_at = datetime('now') WHERE id = ?").run(u.id)
          }
        } else {
          db.prepare("UPDATE items SET repair_quantity = repair_quantity + ?, updated_at = datetime('now') WHERE id = ?").run(qty, itemId)
        }
        const rem = content.quantity - qty
        if (rem === 0) {
          db.prepare('DELETE FROM kit_contents WHERE id = ?').run(content.id)
        } else {
          db.prepare('UPDATE kit_contents SET quantity = ? WHERE id = ?').run(rem, content.id)
        }
      }

      let nextAssignStatus = 'Returned'
      let returnedInc = 1
      let lostInc = 0

      if (conditionStatus === 'Lost') {
        nextAssignStatus = 'Lost'
        returnedInc = 0
        lostInc = 1
        db.prepare("UPDATE kits SET status = 'Retired', notes = ?, updated_at = datetime('now') WHERE id = ?").run(
          `Lost during check-in. ${notes}`,
          kit.id
        )
        const contents = db.prepare('SELECT item_id, quantity FROM kit_contents WHERE kit_id = ?').all(kit.id)
        for (const c of contents) {
          db.prepare("UPDATE items SET quantity_on_hand = MAX(0, quantity_on_hand - ?), updated_at = datetime('now') WHERE id = ?").run(c.quantity, c.item_id)
        }
        db.prepare("UPDATE units SET status = 'Lost/Damaged', kit_id = NULL, updated_at = datetime('now') WHERE kit_id = ?").run(kit.id)
        db.prepare('DELETE FROM kit_contents WHERE kit_id = ?').run(kit.id)
      } else if (conditionStatus === 'Damaged' && damagedParts.length === 0) {
        db.prepare("UPDATE kits SET status = 'Under Repair', notes = ?, updated_at = datetime('now') WHERE id = ?").run(
          notes || kit.notes,
          kit.id
        )
      } else {
        db.prepare("UPDATE kits SET status = 'In Stock', updated_at = datetime('now') WHERE id = ?").run(kit.id)
        syncKitIncompleteStatus(db, kit.id)
      }

      db.prepare(`
        UPDATE assignments
        SET quantity_returned = quantity_returned + ?, quantity_consumed_or_lost = quantity_consumed_or_lost + ?,
            status = ?, returned_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(returnedInc, lostInc, nextAssignStatus, assign.id)
    }

    const txnRef = nextCode(db, 'transactions', 'transaction_ref', 'TXN', 5)
    db.prepare(`
      INSERT INTO transactions (
        transaction_ref, type, resource_type, item_id, unit_id, kit_id,
        assignment_id, project_id, quantity, receiving_user_id, staff_user_id,
        condition_status, missing_parts_json, damaged_parts_json, notes
      ) VALUES (?, 'check_in', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      txnRef,
      assign.resource_type,
      assign.item_id,
      assign.unit_id,
      assign.kit_id,
      assign.id,
      assign.project_id,
      totalProcessed,
      assign.responsible_user_id,
      actor.id,
      conditionStatus,
      missingParts.length > 0 ? JSON.stringify(missingParts) : '',
      damagedParts.length > 0 ? JSON.stringify(damagedParts) : '',
      notes
    )

    recordAudit(db, {
      actor,
      action: 'CHECK_IN',
      entityType: assign.resource_type,
      entityId: entityCode,
      quantity: totalProcessed,
      projectId: assign.project_id,
      authorizingUserId: actor.id,
      newValues: {
        assignment_code: assign.assignment_code,
        transaction_ref: txnRef,
        condition_status: conditionStatus,
        returned_good: returnedGoodQty,
        damaged: damagedQty,
        lost: lostQty,
        missing_parts: missingParts,
        damaged_parts: damagedParts,
      },
      ipAddress,
    })

    return {
      assignment_id: assign.id,
      assignment_code: assign.assignment_code,
      transaction_ref: txnRef,
      condition_status: conditionStatus,
    }
  })
}

export function listAssignments(db, filters = {}) {
  const conditions = []
  const params = []

  if (filters.status && filters.status !== 'All') {
    if (filters.status === 'Overdue') {
      conditions.push("a.status = 'Active' AND a.expected_return_date IS NOT NULL AND date(a.expected_return_date) < date('now')")
    } else {
      conditions.push('a.status = ?')
      params.push(filters.status)
    }
  }
  if (filters.projectId) {
    conditions.push('a.project_id = ?')
    params.push(Number(filters.projectId))
  }
  if (filters.search) {
    conditions.push('(a.assignment_code LIKE ? OR p.title LIKE ? OR u.name LIKE ? OR i.name LIKE ? OR k.name LIKE ? OR un.unit_code LIKE ?)')
    const like = `%${filters.search.trim()}%`
    params.push(like, like, like, like, like, like)
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  return db.prepare(`
    SELECT
      a.*,
      (a.quantity_assigned - a.quantity_returned - a.quantity_consumed_or_lost) AS quantity_outstanding,
      CASE
        WHEN a.status = 'Active' AND a.expected_return_date IS NOT NULL AND date(a.expected_return_date) < date('now')
        THEN 1 ELSE 0
      END AS is_overdue,
      p.project_code, p.title AS project_title,
      u.name AS responsible_user_name, u.email AS responsible_user_email,
      staff.name AS checked_out_by_name,
      i.item_code, i.name AS item_name, i.unit_of_measure,
      un.unit_code,
      k.kit_code, k.name AS kit_name
    FROM assignments a
    JOIN projects p ON p.id = a.project_id
    JOIN users u ON u.id = a.responsible_user_id
    JOIN users staff ON staff.id = a.checked_out_by
    LEFT JOIN items i ON i.id = a.item_id
    LEFT JOIN units un ON un.id = a.unit_id
    LEFT JOIN kits k ON k.id = a.kit_id
    ${whereClause}
    ORDER BY CASE WHEN a.status = 'Active' THEN 0 ELSE 1 END, a.id DESC
  `).all(...params)
}

export function listTransactions(db, limit = 50) {
  return db.prepare(`
    SELECT
      t.*,
      p.project_code, p.title AS project_title,
      staff.name AS staff_user_name,
      recv.name AS receiving_user_name,
      i.item_code, i.name AS item_name,
      un.unit_code,
      k.kit_code, k.name AS kit_name
    FROM transactions t
    LEFT JOIN projects p ON p.id = t.project_id
    LEFT JOIN users staff ON staff.id = t.staff_user_id
    LEFT JOIN users recv ON recv.id = t.receiving_user_id
    LEFT JOIN items i ON i.id = t.item_id
    LEFT JOIN units un ON un.id = t.unit_id
    LEFT JOIN kits k ON k.id = t.kit_id
    ORDER BY t.id DESC
    LIMIT ?
  `).all(Math.min(200, Math.max(1, Number(limit) || 50)))
}
