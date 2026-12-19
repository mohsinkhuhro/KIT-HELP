import { nextCode, withImmediateTransaction } from '../db/connection.js'
import { recordAudit } from './audit.service.js'
import { computeItemStock } from './inventory.service.js'
import {
  AppError,
  optionalString,
  requireEnum,
  requireInt,
  requireString,
} from '../utils/validation.js'

export const KIT_STATUSES = ['In Stock', 'In Project', 'Under Repair', 'Incomplete', 'Retired']

export function computeKitCompleteness(db, kit) {
  const requiredRows = db.prepare(`
    SELECT kti.item_id, kti.required_quantity, i.item_code, i.name, i.unit_of_measure, i.track_individually
    FROM kit_template_items kti
    JOIN items i ON i.id = kti.item_id
    WHERE kti.template_id = ?
    ORDER BY i.name ASC
  `).all(kit.template_id)

  const actualRows = db.prepare(`
    SELECT kc.item_id, kc.quantity, i.item_code, i.name, i.unit_of_measure, i.track_individually
    FROM kit_contents kc
    JOIN items i ON i.id = kc.item_id
    WHERE kc.kit_id = ?
    ORDER BY i.name ASC
  `).all(kit.id)

  const actualMap = new Map(actualRows.map((r) => [r.item_id, r]))
  const requiredMap = new Map(requiredRows.map((r) => [r.item_id, r]))

  const missingParts = []
  const checklist = []
  let requiredTotal = 0
  let actualMatchedTotal = 0

  for (const req of requiredRows) {
    const actual = actualMap.get(req.item_id)
    const actualQty = actual ? actual.quantity : 0
    const missingQty = Math.max(0, req.required_quantity - actualQty)
    requiredTotal += req.required_quantity
    actualMatchedTotal += Math.min(req.required_quantity, actualQty)

    if (missingQty > 0) {
      missingParts.push({
        item_id: req.item_id,
        item_code: req.item_code,
        name: req.name,
        required_quantity: req.required_quantity,
        actual_quantity: actualQty,
        missing_quantity: missingQty,
      })
    }

    checklist.push({
      item_id: req.item_id,
      item_code: req.item_code,
      name: req.name,
      unit_of_measure: req.unit_of_measure,
      track_individually: Boolean(req.track_individually),
      required_quantity: req.required_quantity,
      actual_quantity: actualQty,
      missing_quantity: missingQty,
    })
  }

  for (const act of actualRows) {
    if (!requiredMap.has(act.item_id) && act.quantity > 0) {
      checklist.push({
        item_id: act.item_id,
        item_code: act.item_code,
        name: act.name,
        unit_of_measure: act.unit_of_measure,
        track_individually: Boolean(act.track_individually),
        required_quantity: 0,
        actual_quantity: act.quantity,
        missing_quantity: 0,
      })
    }
  }

  return {
    completeness: missingParts.length === 0 ? 'Complete' : 'Missing Parts',
    missing_parts: missingParts,
    checklist,
    required_total: requiredTotal,
    actual_matched_total: actualMatchedTotal,
  }
}

export function syncKitIncompleteStatus(db, kitId) {
  const kit = db.prepare('SELECT * FROM kits WHERE id = ?').get(kitId)
  if (!kit) return null
  if (kit.status === 'In Project' || kit.status === 'Under Repair' || kit.status === 'Retired') {
    return kit.status
  }
  const comp = computeKitCompleteness(db, kit)
  const targetStatus = comp.completeness === 'Complete' ? 'In Stock' : 'Incomplete'
  if (targetStatus !== kit.status) {
    db.prepare("UPDATE kits SET status = ?, updated_at = datetime('now') WHERE id = ?").run(targetStatus, kitId)
  }
  return targetStatus
}

export function listTemplates(db) {
  const templates = db.prepare('SELECT * FROM kit_templates WHERE is_archived = 0 ORDER BY name ASC').all()
  return templates.map((t) => {
    const items = db.prepare(`
      SELECT kti.*, i.item_code, i.name, i.unit_of_measure, i.track_individually
      FROM kit_template_items kti
      JOIN items i ON i.id = kti.item_id
      WHERE kti.template_id = ?
      ORDER BY i.name ASC
    `).all(t.id)
    const kitCount = db.prepare("SELECT COUNT(*) AS count FROM kits WHERE template_id = ? AND status != 'Retired'").get(t.id).count
    return { ...t, items, kit_count: kitCount }
  })
}

export function createTemplate(db, payload, actor, ipAddress = '') {
  const name = requireString(payload.name, 'Template name', { min: 2, max: 140 })
  const description = optionalString(payload.description, 'Description', { max: 2000 })
  const imageUrl = optionalString(payload.image_url, 'Image URL', { max: 500 })
  const items = Array.isArray(payload.items) ? payload.items : []
  if (items.length === 0) {
    throw new AppError(400, 'Kit template must include at least one required item.', 'VALIDATION_ERROR')
  }

  return withImmediateTransaction(db, () => {
    const dup = db.prepare('SELECT id FROM kit_templates WHERE LOWER(name) = LOWER(?)').get(name)
    if (dup) {
      throw new AppError(409, `A kit template named "${name}" already exists.`, 'DUPLICATE_TEMPLATE')
    }

    const tplCode = nextCode(db, 'kit_templates', 'template_code', 'TPL')
    const res = db.prepare(`
      INSERT INTO kit_templates (template_code, name, description, image_url, created_by)
      VALUES (?, ?, ?, ?, ?)
    `).run(tplCode, name, description, imageUrl, actor.id)
    const templateId = Number(res.lastInsertRowid)

    const seenItems = new Set()
    for (const entry of items) {
      const itemId = requireInt(entry.item_id, 'Item ID', { min: 1 })
      const reqQty = requireInt(entry.required_quantity, 'Required quantity', { min: 1, max: 10000 })
      if (seenItems.has(itemId)) {
        throw new AppError(400, 'Duplicate item in template contents list.', 'VALIDATION_ERROR')
      }
      seenItems.add(itemId)

      const itemRow = db.prepare('SELECT id, is_archived FROM items WHERE id = ?').get(itemId)
      if (!itemRow || itemRow.is_archived) {
        throw new AppError(404, `Referenced inventory item #${itemId} does not exist or is archived.`, 'NOT_FOUND')
      }
      db.prepare('INSERT INTO kit_template_items (template_id, item_id, required_quantity) VALUES (?, ?, ?)').run(templateId, itemId, reqQty)
    }

    recordAudit(db, {
      actor,
      action: 'KIT_TEMPLATE_CREATED',
      entityType: 'kit_template',
      entityId: tplCode,
      newValues: { name, items_count: items.length },
      ipAddress,
    })

    return listTemplates(db).find((t) => t.id === templateId)
  })
}

export function updateTemplate(db, templateId, payload, actor, ipAddress = '') {
  return withImmediateTransaction(db, () => {
    const existing = db.prepare('SELECT * FROM kit_templates WHERE id = ?').get(Number(templateId))
    if (!existing) {
      throw new AppError(404, 'Kit template not found.', 'NOT_FOUND')
    }

    const name = payload.name !== undefined ? requireString(payload.name, 'Template name', { min: 2, max: 140 }) : existing.name
    const description = payload.description !== undefined ? optionalString(payload.description, 'Description', { max: 2000 }) : existing.description
    const imageUrl = payload.image_url !== undefined ? optionalString(payload.image_url, 'Image URL', { max: 500 }) : existing.image_url

    db.prepare(`
      UPDATE kit_templates SET name = ?, description = ?, image_url = ?, updated_at = datetime('now') WHERE id = ?
    `).run(name, description, imageUrl, existing.id)

    if (Array.isArray(payload.items)) {
      if (payload.items.length === 0) {
        throw new AppError(400, 'Kit template must include at least one required item.', 'VALIDATION_ERROR')
      }
      db.prepare('DELETE FROM kit_template_items WHERE template_id = ?').run(existing.id)
      const seenItems = new Set()
      for (const entry of payload.items) {
        const itemId = requireInt(entry.item_id, 'Item ID', { min: 1 })
        const reqQty = requireInt(entry.required_quantity, 'Required quantity', { min: 1, max: 10000 })
        if (seenItems.has(itemId)) {
          throw new AppError(400, 'Duplicate item in template contents list.', 'VALIDATION_ERROR')
        }
        seenItems.add(itemId)
        const itemRow = db.prepare('SELECT id, is_archived FROM items WHERE id = ?').get(itemId)
        if (!itemRow || itemRow.is_archived) {
          throw new AppError(404, `Referenced inventory item #${itemId} does not exist or is archived.`, 'NOT_FOUND')
        }
        db.prepare('INSERT INTO kit_template_items (template_id, item_id, required_quantity) VALUES (?, ?, ?)').run(existing.id, itemId, reqQty)
      }

      // Re-evaluate completeness/status for all kits using this template
      const relatedKits = db.prepare('SELECT id FROM kits WHERE template_id = ?').all(existing.id)
      for (const rk of relatedKits) {
        syncKitIncompleteStatus(db, rk.id)
      }
    }

    recordAudit(db, {
      actor,
      action: 'KIT_TEMPLATE_UPDATED',
      entityType: 'kit_template',
      entityId: existing.template_code,
      previousValues: { name: existing.name },
      newValues: { name },
      ipAddress,
    })

    return listTemplates(db).find((t) => t.id === existing.id)
  })
}

export function listKits(db, filters = {}) {
  const conditions = []
  const params = []

  if (filters.includeRetired !== true && filters.includeRetired !== 'true') {
    conditions.push("k.status != 'Retired'")
  }
  if (filters.search) {
    conditions.push('(k.name LIKE ? OR k.kit_code LIKE ? OR kt.name LIKE ? OR k.location LIKE ?)')
    const like = `%${filters.search.trim()}%`
    params.push(like, like, like, like)
  }
  if (filters.status) {
    conditions.push('k.status = ?')
    params.push(filters.status)
  }
  if (filters.templateId) {
    conditions.push('k.template_id = ?')
    params.push(Number(filters.templateId))
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const kits = db.prepare(`
    SELECT k.*, kt.name AS template_name, kt.template_code, kt.image_url AS template_image_url
    FROM kits k
    JOIN kit_templates kt ON kt.id = k.template_id
    ${whereClause}
    ORDER BY k.id DESC
  `).all(...params)

  let enriched = kits.map((k) => {
    const comp = computeKitCompleteness(db, k)
    const activeAssign = db.prepare(`
      SELECT a.id, a.project_id, p.title AS project_title, p.project_code,
             u.name AS responsible_user_name, a.expected_return_date
      FROM assignments a
      JOIN projects p ON p.id = a.project_id
      JOIN users u ON u.id = a.responsible_user_id
      WHERE a.kit_id = ? AND a.status = 'Active'
      LIMIT 1
    `).get(k.id)

    return {
      ...k,
      completeness: comp.completeness,
      missing_parts: comp.missing_parts,
      missing_parts_count: comp.missing_parts.length,
      current_assignment: activeAssign || null,
    }
  })

  if (filters.completeness) {
    enriched = enriched.filter((k) => k.completeness === filters.completeness)
  }

  return enriched
}

export function getKitDetail(db, idOrCode) {
  const kit = db.prepare(`
    SELECT k.*, kt.name AS template_name, kt.template_code, kt.description AS template_description, kt.image_url AS template_image_url
    FROM kits k
    JOIN kit_templates kt ON kt.id = k.template_id
    WHERE k.id = ? OR k.kit_code = ? OR k.qr_code = ?
  `).get(Number(idOrCode) || -1, String(idOrCode), String(idOrCode))

  if (!kit) {
    throw new AppError(404, 'Kit not found.', 'NOT_FOUND')
  }

  const comp = computeKitCompleteness(db, kit)
  const linkedUnits = db.prepare(`
    SELECT u.*, i.name AS item_name, i.item_code
    FROM units u
    JOIN items i ON i.id = u.item_id
    WHERE u.kit_id = ?
    ORDER BY u.id ASC
  `).all(kit.id)

  const assignments = db.prepare(`
    SELECT a.*, p.project_code, p.title AS project_title, p.status AS project_status,
           u.name AS responsible_user_name, u.email AS responsible_user_email
    FROM assignments a
    JOIN projects p ON p.id = a.project_id
    JOIN users u ON u.id = a.responsible_user_id
    WHERE a.kit_id = ?
    ORDER BY a.id DESC
  `).all(kit.id)

  const transactions = db.prepare(`
    SELECT t.*, p.title AS project_title, staff.name AS staff_user_name, recv.name AS receiving_user_name
    FROM transactions t
    LEFT JOIN projects p ON p.id = t.project_id
    LEFT JOIN users staff ON staff.id = t.staff_user_id
    LEFT JOIN users recv ON recv.id = t.receiving_user_id
    WHERE t.kit_id = ?
    ORDER BY t.id DESC
    LIMIT 50
  `).all(kit.id)

  return {
    ...kit,
    ...comp,
    linked_units: linkedUnits,
    current_project: assignments.find((a) => a.status === 'Active') || null,
    assignments,
    transactions,
  }
}

export function createKit(db, payload, actor, ipAddress = '') {
  const templateId = requireInt(payload.template_id, 'Kit template', { min: 1 })
  const name = requireString(payload.name, 'Kit name', { min: 2, max: 140 })
  const location = optionalString(payload.location, 'Location', { max: 160 })
  const notes = optionalString(payload.notes, 'Notes', { max: 1000 })
  const autoPopulate = payload.auto_populate !== false

  return withImmediateTransaction(db, () => {
    const template = db.prepare('SELECT * FROM kit_templates WHERE id = ? AND is_archived = 0').get(templateId)
    if (!template) {
      throw new AppError(404, 'Kit template not found.', 'NOT_FOUND')
    }

    const kitCode = nextCode(db, 'kits', 'kit_code', 'KIT')
    const qrCode = `LOB:KIT:${kitCode}`

    const res = db.prepare(`
      INSERT INTO kits (kit_code, name, template_id, qr_code, location, status, notes, created_by)
      VALUES (?, ?, ?, ?, ?, 'Incomplete', ?, ?)
    `).run(kitCode, name, templateId, qrCode, location, notes, actor.id)
    const kitId = Number(res.lastInsertRowid)

    if (autoPopulate) {
      const reqItems = db.prepare('SELECT item_id, required_quantity FROM kit_template_items WHERE template_id = ?').all(templateId)
      for (const reqItem of reqItems) {
        const item = db.prepare('SELECT * FROM items WHERE id = ?').get(reqItem.item_id)
        const stock = computeItemStock(db, item)
        const allocateQty = Math.min(reqItem.required_quantity, stock.available_quantity)
        if (allocateQty > 0) {
          allocateItemToKitInternal(db, kitId, location, item, allocateQty)
        }
      }
    }

    syncKitIncompleteStatus(db, kitId)

    recordAudit(db, {
      actor,
      action: 'KIT_CREATED',
      entityType: 'kit',
      entityId: kitCode,
      newValues: { name, template_id: templateId, auto_populate: autoPopulate },
      ipAddress,
    })

    return getKitDetail(db, kitId)
  })
}

function allocateItemToKitInternal(db, kitId, kitLocation, item, quantity) {
  if (item.track_individually) {
    const freeUnits = db.prepare(`
      SELECT id FROM units
      WHERE item_id = ? AND status = 'In Stock' AND kit_id IS NULL
      ORDER BY id ASC
      LIMIT ?
    `).all(item.id, quantity)

    if (freeUnits.length < quantity) {
      throw new AppError(409, `Only ${freeUnits.length} available unit(s) of "${item.name}" can be allocated.`, 'INSUFFICIENT_AVAILABLE_STOCK')
    }
    for (const u of freeUnits) {
      db.prepare("UPDATE units SET kit_id = ?, location = ?, updated_at = datetime('now') WHERE id = ?").run(
        kitId,
        kitLocation ? `${kitLocation} (Kit #${kitId})` : `Kit #${kitId}`,
        u.id
      )
    }
  }

  const existingContent = db.prepare('SELECT id, quantity FROM kit_contents WHERE kit_id = ? AND item_id = ?').get(kitId, item.id)
  if (existingContent) {
    db.prepare('UPDATE kit_contents SET quantity = quantity + ? WHERE id = ?').run(quantity, existingContent.id)
  } else {
    db.prepare('INSERT INTO kit_contents (kit_id, item_id, quantity) VALUES (?, ?, ?)').run(kitId, item.id, quantity)
  }
}

export function addKitContent(db, kitId, payload, actor, ipAddress = '') {
  const itemId = requireInt(payload.item_id, 'Item', { min: 1 })
  const quantity = requireInt(payload.quantity, 'Quantity', { min: 1, max: 10000 })

  return withImmediateTransaction(db, () => {
    const kit = db.prepare('SELECT * FROM kits WHERE id = ?').get(Number(kitId))
    if (!kit || kit.status === 'Retired') {
      throw new AppError(404, 'Active kit not found.', 'NOT_FOUND')
    }
    if (kit.status === 'In Project') {
      throw new AppError(409, 'Cannot modify kit contents while kit is checked out to a project.', 'KIT_IN_PROJECT')
    }

    const item = db.prepare('SELECT * FROM items WHERE id = ? AND is_archived = 0').get(itemId)
    if (!item) {
      throw new AppError(404, 'Inventory item not found.', 'NOT_FOUND')
    }

    const stock = computeItemStock(db, item)
    if (stock.available_quantity < quantity) {
      throw new AppError(
        409,
        `Insufficient available stock for "${item.name}". Available: ${stock.available_quantity}, Requested: ${quantity}.`,
        'INSUFFICIENT_AVAILABLE_STOCK'
      )
    }

    allocateItemToKitInternal(db, kit.id, kit.location, item, quantity)
    syncKitIncompleteStatus(db, kit.id)

    recordAudit(db, {
      actor,
      action: 'KIT_CONTENT_ADDED',
      entityType: 'kit',
      entityId: kit.kit_code,
      quantity,
      newValues: { item_code: item.item_code, item_name: item.name, added_quantity: quantity },
      ipAddress,
    })

    return getKitDetail(db, kit.id)
  })
}

export function removeKitContent(db, kitId, payload, actor, ipAddress = '') {
  const itemId = requireInt(payload.item_id, 'Item', { min: 1 })
  const quantity = requireInt(payload.quantity, 'Quantity', { min: 1, max: 10000 })

  return withImmediateTransaction(db, () => {
    const kit = db.prepare('SELECT * FROM kits WHERE id = ?').get(Number(kitId))
    if (!kit || kit.status === 'Retired') {
      throw new AppError(404, 'Active kit not found.', 'NOT_FOUND')
    }
    if (kit.status === 'In Project') {
      throw new AppError(409, 'Cannot remove kit contents while kit is checked out to a project.', 'KIT_IN_PROJECT')
    }

    const content = db.prepare('SELECT * FROM kit_contents WHERE kit_id = ? AND item_id = ?').get(kit.id, itemId)
    if (!content || content.quantity < quantity) {
      throw new AppError(400, 'Cannot remove more items than currently exist inside the kit.', 'INVALID_QUANTITY')
    }

    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(itemId)
    if (item && item.track_individually) {
      const kitUnits = db.prepare('SELECT id FROM units WHERE kit_id = ? AND item_id = ? ORDER BY id DESC LIMIT ?').all(kit.id, itemId, quantity)
      for (const u of kitUnits) {
        db.prepare("UPDATE units SET kit_id = NULL, location = ?, updated_at = datetime('now') WHERE id = ?").run(item.storage_location, u.id)
      }
    }

    const remaining = content.quantity - quantity
    if (remaining === 0) {
      db.prepare('DELETE FROM kit_contents WHERE id = ?').run(content.id)
    } else {
      db.prepare('UPDATE kit_contents SET quantity = ? WHERE id = ?').run(remaining, content.id)
    }

    syncKitIncompleteStatus(db, kit.id)

    recordAudit(db, {
      actor,
      action: 'KIT_CONTENT_REMOVED',
      entityType: 'kit',
      entityId: kit.kit_code,
      quantity,
      newValues: { item_code: item?.item_code, item_name: item?.name, removed_quantity: quantity },
      ipAddress,
    })

    return getKitDetail(db, kit.id)
  })
}

export function updateKit(db, kitId, payload, actor, ipAddress = '') {
  return withImmediateTransaction(db, () => {
    const kit = db.prepare('SELECT * FROM kits WHERE id = ?').get(Number(kitId))
    if (!kit) {
      throw new AppError(404, 'Kit not found.', 'NOT_FOUND')
    }

    const activeAssign = db.prepare("SELECT id FROM assignments WHERE kit_id = ? AND status = 'Active'").get(kit.id)
    if (activeAssign && payload.status && payload.status !== kit.status) {
      throw new AppError(409, 'Kit is currently checked out to a project. Check it in before changing status.', 'KIT_IN_PROJECT')
    }

    const name = payload.name !== undefined ? requireString(payload.name, 'Kit name', { min: 2, max: 140 }) : kit.name
    const location = payload.location !== undefined ? optionalString(payload.location, 'Location', { max: 160 }) : kit.location
    const notes = payload.notes !== undefined ? optionalString(payload.notes, 'Notes', { max: 1000 }) : kit.notes
    let status = payload.status !== undefined ? requireEnum(payload.status, 'Status', KIT_STATUSES) : kit.status

    // Retiring a kit releases its allocated contents back to available inventory
    if (status === 'Retired' && kit.status !== 'Retired') {
      db.prepare("UPDATE units SET kit_id = NULL, updated_at = datetime('now') WHERE kit_id = ?").run(kit.id)
      db.prepare('DELETE FROM kit_contents WHERE kit_id = ?').run(kit.id)
    }

    db.prepare(`
      UPDATE kits SET name = ?, location = ?, notes = ?, status = ?, updated_at = datetime('now') WHERE id = ?
    `).run(name, location, notes, status, kit.id)

    if (status === 'In Stock' || status === 'Incomplete') {
      status = syncKitIncompleteStatus(db, kit.id)
    }

    recordAudit(db, {
      actor,
      action: status !== kit.status ? 'KIT_STATUS_CHANGED' : 'KIT_UPDATED',
      entityType: 'kit',
      entityId: kit.kit_code,
      previousValues: { name: kit.name, status: kit.status, location: kit.location },
      newValues: { name, status, location },
      ipAddress,
    })

    return getKitDetail(db, kit.id)
  })
}
