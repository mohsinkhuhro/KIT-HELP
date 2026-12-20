import { nextCode, withImmediateTransaction } from '../db/connection.js'
import { recordAudit } from './audit.service.js'
import {
  AppError,
  optionalIsoDate,
  optionalNonNegativeFloat,
  optionalString,
  requireEnum,
  requireInt,
  requireString,
} from '../utils/validation.js'

export const ITEM_STATUSES = ['In Stock', 'Checked Out', 'In Project', 'Under Repair', 'Lost/Damaged', 'Retired']

export function computeItemStock(db, item) {
  if (!item) return null

  if (item.track_individually) {
    const unitStats = db.prepare(`
      SELECT
        COUNT(CASE WHEN status != 'Retired' THEN 1 END) AS on_hand,
        COUNT(CASE WHEN status != 'Retired' AND kit_id IS NOT NULL THEN 1 END) AS allocated_to_kits,
        COUNT(CASE WHEN status IN ('Checked Out', 'In Project') AND kit_id IS NULL THEN 1 END) AS allocated_to_projects,
        COUNT(CASE WHEN status = 'Under Repair' THEN 1 END) AS under_repair,
        COUNT(CASE WHEN status = 'Lost/Damaged' THEN 1 END) AS lost_damaged,
        COUNT(CASE WHEN status != 'Retired' AND (kit_id IS NOT NULL OR status IN ('Checked Out', 'In Project', 'Under Repair', 'Lost/Damaged')) THEN 1 END) AS allocated,
        COUNT(CASE WHEN status = 'In Stock' AND kit_id IS NULL THEN 1 END) AS available
      FROM units
      WHERE item_id = ?
    `).get(item.id)

    const onHand = unitStats.on_hand || 0
    const allocated = unitStats.allocated || 0
    const available = unitStats.available || 0

    return {
      quantity_on_hand: onHand,
      allocated_quantity: allocated,
      available_quantity: available,
      allocated_to_kits: unitStats.allocated_to_kits || 0,
      allocated_to_projects: unitStats.allocated_to_projects || 0,
      under_repair_quantity: unitStats.under_repair || 0,
      lost_damaged_quantity: unitStats.lost_damaged || 0,
      is_low_stock: !item.is_archived && item.status !== 'Retired' && available <= item.low_stock_threshold,
    }
  }

  const kitRow = db.prepare(`
    SELECT COALESCE(SUM(kc.quantity), 0) AS qty
    FROM kit_contents kc
    JOIN kits k ON k.id = kc.kit_id
    WHERE kc.item_id = ? AND k.status != 'Retired'
  `).get(item.id)

  const assignRow = db.prepare(`
    SELECT COALESCE(SUM(quantity_assigned - quantity_returned - quantity_consumed_or_lost), 0) AS qty
    FROM assignments
    WHERE resource_type = 'item' AND item_id = ? AND status IN ('Active', 'Retained')
  `).get(item.id)

  const onHand = item.quantity_on_hand
  const allocatedToKits = kitRow.qty || 0
  const allocatedToProjects = assignRow.qty || 0
  const underRepair = item.repair_quantity || 0
  const allocated = allocatedToKits + allocatedToProjects + underRepair
  const available = Math.max(0, onHand - allocated)

  return {
    quantity_on_hand: onHand,
    allocated_quantity: allocated,
    available_quantity: available,
    allocated_to_kits: allocatedToKits,
    allocated_to_projects: allocatedToProjects,
    under_repair_quantity: underRepair,
    lost_damaged_quantity: 0,
    is_low_stock: !item.is_archived && item.status !== 'Retired' && available <= item.low_stock_threshold,
  }
}

export function enrichItem(db, item) {
  if (!item) return null
  const stock = computeItemStock(db, item)
  return {
    ...item,
    track_individually: Boolean(item.track_individually),
    is_archived: Boolean(item.is_archived),
    ...stock,
  }
}

export function matchingItems(db, filters = {}) {
  const conditions = []
  const params = []

  if (filters.includeArchived !== true && filters.includeArchived !== 'true') {
    conditions.push('i.is_archived = 0')
  }
  if (filters.search) {
    conditions.push('(i.name LIKE ? OR i.item_code LIKE ? OR i.category LIKE ? OR i.storage_location LIKE ?)')
    const like = `%${filters.search.trim()}%`
    params.push(like, like, like, like)
  }
  if (filters.category) {
    conditions.push('i.category = ?')
    params.push(filters.category)
  }
  if (filters.status) {
    conditions.push('i.status = ?')
    params.push(filters.status)
  }
  if (filters.location) {
    conditions.push('i.storage_location LIKE ?')
    params.push(`%${filters.location.trim()}%`)
  }
  if (filters.projectId) {
    conditions.push(`EXISTS (
      SELECT 1 FROM assignments a
      LEFT JOIN kits k ON k.id = a.kit_id
      LEFT JOIN kit_contents kc ON kc.kit_id = k.id
      WHERE a.project_id = ? AND a.status = 'Active'
        AND (a.item_id = i.id OR kc.item_id = i.id)
    )`)
    params.push(Number(filters.projectId))
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const sortMap = {
    name_asc: 'i.name ASC',
    name_desc: 'i.name DESC',
    code_asc: 'i.item_code ASC',
    qty_desc: 'i.quantity_on_hand DESC',
    qty_asc: 'i.quantity_on_hand ASC',
    updated_desc: 'i.updated_at DESC',
  }
  const orderBy = sortMap[filters.sort] || 'i.name ASC'

  const rows = db.prepare(`SELECT i.* FROM items i ${whereClause} ORDER BY ${orderBy}`).all(...params)
  let enriched = rows.map((row) => enrichItem(db, row))

  if (filters.lowStockOnly === true || filters.lowStockOnly === 'true') {
    enriched = enriched.filter((item) => item.is_low_stock)
  }

  return enriched
}

export function listItems(db, filters = {}) {
  const enriched = matchingItems(db, filters)
  const total = enriched.length
  const page = Math.max(1, Number(filters.page) || 1)
  const limit = Math.min(200, Math.max(1, Number(filters.limit) || 25))
  const offset = (page - 1) * limit
  const paged = enriched.slice(offset, offset + limit)

  const categories = db
    .prepare('SELECT DISTINCT category FROM items WHERE is_archived = 0 ORDER BY category ASC')
    .all()
    .map((r) => r.category)

  const locations = db
    .prepare("SELECT DISTINCT storage_location FROM items WHERE is_archived = 0 AND storage_location != '' ORDER BY storage_location ASC")
    .all()
    .map((r) => r.storage_location)

  return {
    items: paged,
    total,
    page,
    limit,
    categories,
    locations,
  }
}

export function getItemDetail(db, idOrCode) {
  const item = db
    .prepare('SELECT * FROM items WHERE id = ? OR item_code = ?')
    .get(Number(idOrCode) || -1, String(idOrCode))

  if (!item) {
    throw new AppError(404, 'Inventory item not found.', 'NOT_FOUND')
  }

  const enriched = enrichItem(db, item)

  const units = item.track_individually
    ? db.prepare(`
        SELECT u.*, k.kit_code, k.name AS kit_name,
          (SELECT a.project_id FROM assignments a WHERE a.unit_id = u.id AND a.status = 'Active' LIMIT 1) AS active_project_id,
          (SELECT p.title FROM assignments a JOIN projects p ON p.id = a.project_id WHERE a.unit_id = u.id AND a.status = 'Active' LIMIT 1) AS active_project_title
        FROM units u
        LEFT JOIN kits k ON k.id = u.kit_id
        WHERE u.item_id = ?
        ORDER BY u.id ASC
      `).all(item.id)
    : []

  const kitAllocations = db.prepare(`
    SELECT kc.quantity, k.id AS kit_id, k.kit_code, k.name AS kit_name, k.status AS kit_status, k.location
    FROM kit_contents kc
    JOIN kits k ON k.id = kc.kit_id
    WHERE kc.item_id = ? AND k.status != 'Retired' AND kc.quantity > 0
  `).all(item.id)

  const assignments = db.prepare(`
    SELECT
      a.*,
      p.project_code,
      p.title AS project_title,
      p.status AS project_status,
      u.name AS responsible_user_name,
      u.email AS responsible_user_email,
      un.unit_code
    FROM assignments a
    JOIN projects p ON p.id = a.project_id
    JOIN users u ON u.id = a.responsible_user_id
    LEFT JOIN units un ON un.id = a.unit_id
    WHERE a.item_id = ? OR (a.unit_id IN (SELECT id FROM units WHERE item_id = ?))
    ORDER BY a.id DESC
  `).all(item.id, item.id)

  const transactions = db.prepare(`
    SELECT
      t.*,
      p.title AS project_title,
      staff.name AS staff_user_name,
      recv.name AS receiving_user_name
    FROM transactions t
    LEFT JOIN projects p ON p.id = t.project_id
    LEFT JOIN users staff ON staff.id = t.staff_user_id
    LEFT JOIN users recv ON recv.id = t.receiving_user_id
    WHERE t.item_id = ? OR (t.unit_id IN (SELECT id FROM units WHERE item_id = ?))
    ORDER BY t.id DESC
    LIMIT 50
  `).all(item.id, item.id)

  return {
    ...enriched,
    units,
    kit_allocations: kitAllocations,
    assignments,
    transactions,
  }
}

export function createItem(db, payload, actor, ipAddress = '') {
  const name = requireString(payload.name, 'Item name', { min: 2, max: 160 })
  const category = requireString(payload.category, 'Category', { min: 2, max: 100 })
  const description = optionalString(payload.description, 'Description', { max: 2000 })
  const unitOfMeasure = requireString(payload.unit_of_measure || 'pcs', 'Unit of measure', { min: 1, max: 40 })
  const quantityOnHand = requireInt(payload.quantity_on_hand ?? 0, 'Quantity on hand', { min: 0, max: 100000 })
  const storageLocation = optionalString(payload.storage_location, 'Storage location', { max: 160 })
  const purchaseDate = optionalIsoDate(payload.purchase_date, 'Purchase date')
  const purchaseCost = optionalNonNegativeFloat(payload.purchase_cost, 'Purchase cost')
  const defaultThresholdRow = db.prepare("SELECT value FROM app_settings WHERE key = 'default_low_stock_threshold'").get()
  const fallbackThreshold = Number.parseInt(defaultThresholdRow?.value || '5', 10) || 5
  const lowStockThreshold = requireInt(
    payload.low_stock_threshold ?? fallbackThreshold,
    'Low-stock threshold',
    { min: 0, max: 100000 }
  )
  const trackIndividually = payload.track_individually === true || payload.track_individually === 1 || payload.track_individually === 'true' ? 1 : 0
  const imageUrl = optionalString(payload.image_url, 'Image URL', { max: 500 })

  return withImmediateTransaction(db, () => {
    const duplicate = db.prepare('SELECT id, item_code FROM items WHERE LOWER(name) = LOWER(?) AND is_archived = 0').get(name)
    if (duplicate) {
      throw new AppError(409, `An active item named "${name}" already exists (${duplicate.item_code}).`, 'DUPLICATE_ITEM')
    }

    const itemCode = payload.item_code
      ? requireString(payload.item_code, 'Item ID', { min: 2, max: 40 }).toUpperCase()
      : nextCode(db, 'items', 'item_code', 'ITM')

    const existingCode = db.prepare('SELECT id FROM items WHERE item_code = ?').get(itemCode)
    if (existingCode) {
      throw new AppError(409, `Item ID ${itemCode} already exists.`, 'DUPLICATE_ITEM_CODE')
    }

    const res = db.prepare(`
      INSERT INTO items (
        item_code, name, category, description, image_url, unit_of_measure,
        quantity_on_hand, storage_location, purchase_date, purchase_cost,
        low_stock_threshold, track_individually, status, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'In Stock', ?)
    `).run(
      itemCode, name, category, description, imageUrl, unitOfMeasure,
      quantityOnHand, storageLocation, purchaseDate, purchaseCost,
      lowStockThreshold, trackIndividually, actor.id
    )
    const itemId = Number(res.lastInsertRowid)

    if (trackIndividually && quantityOnHand > 0) {
      for (let i = 1; i <= quantityOnHand; i++) {
        const unitCode = nextCode(db, 'units', 'unit_code', 'UNT')
        db.prepare(`
          INSERT INTO units (unit_code, item_id, qr_code, serial_number, status, location)
          VALUES (?, ?, ?, ?, 'In Stock', ?)
        `).run(unitCode, itemId, `LOB:UNIT:${unitCode}`, `SN-${itemCode}-${String(i).padStart(3, '0')}`, storageLocation)
      }
    }

    recordAudit(db, {
      actor,
      action: 'ITEM_CREATED',
      entityType: 'item',
      entityId: itemCode,
      quantity: quantityOnHand,
      newValues: { name, category, quantity_on_hand: quantityOnHand, track_individually: Boolean(trackIndividually) },
      ipAddress,
    })

    return getItemDetail(db, itemId)
  })
}

export function updateItem(db, itemId, payload, actor, ipAddress = '') {
  return withImmediateTransaction(db, () => {
    const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(Number(itemId))
    if (!existing) {
      throw new AppError(404, 'Inventory item not found.', 'NOT_FOUND')
    }

    const name = payload.name !== undefined ? requireString(payload.name, 'Item name', { min: 2, max: 160 }) : existing.name
    const category = payload.category !== undefined ? requireString(payload.category, 'Category', { min: 2, max: 100 }) : existing.category
    const description = payload.description !== undefined ? optionalString(payload.description, 'Description', { max: 2000 }) : existing.description
    const unitOfMeasure = payload.unit_of_measure !== undefined ? requireString(payload.unit_of_measure, 'Unit of measure', { min: 1, max: 40 }) : existing.unit_of_measure
    const storageLocation = payload.storage_location !== undefined ? optionalString(payload.storage_location, 'Storage location', { max: 160 }) : existing.storage_location
    const purchaseDate = payload.purchase_date !== undefined ? optionalIsoDate(payload.purchase_date, 'Purchase date') : existing.purchase_date
    const purchaseCost = payload.purchase_cost !== undefined ? optionalNonNegativeFloat(payload.purchase_cost, 'Purchase cost') : existing.purchase_cost
    const lowStockThreshold = payload.low_stock_threshold !== undefined
      ? requireInt(payload.low_stock_threshold, 'Low-stock threshold', { min: 0, max: 100000 })
      : existing.low_stock_threshold
    const status = payload.status !== undefined ? requireEnum(payload.status, 'Status', ITEM_STATUSES) : existing.status
    const imageUrl = payload.image_url !== undefined ? optionalString(payload.image_url, 'Image URL', { max: 500 }) : existing.image_url

    if (name.toLowerCase() !== existing.name.toLowerCase()) {
      const dup = db.prepare('SELECT id, item_code FROM items WHERE LOWER(name) = LOWER(?) AND id != ? AND is_archived = 0').get(name, existing.id)
      if (dup) {
        throw new AppError(409, `Another active item named "${name}" already exists (${dup.item_code}).`, 'DUPLICATE_ITEM')
      }
    }

    let trackIndividually = existing.track_individually
    if (payload.track_individually !== undefined) {
      const requestedTrack = payload.track_individually === true || payload.track_individually === 1 || payload.track_individually === 'true' ? 1 : 0
      if (requestedTrack !== existing.track_individually) {
        if (requestedTrack === 1) {
          const stock = computeItemStock(db, existing)
          if (stock.allocated_quantity > 0) {
            throw new AppError(409, 'Cannot enable individual tracking while units are allocated to kits or projects.', 'CONFLICT')
          }
          trackIndividually = 1
          for (let i = 1; i <= existing.quantity_on_hand; i++) {
            const unitCode = nextCode(db, 'units', 'unit_code', 'UNT')
            db.prepare(`
              INSERT INTO units (unit_code, item_id, qr_code, serial_number, status, location)
              VALUES (?, ?, ?, ?, 'In Stock', ?)
            `).run(unitCode, existing.id, `LOB:UNIT:${unitCode}`, `SN-${existing.item_code}-${String(i).padStart(3, '0')}`, storageLocation)
          }
        } else {
          throw new AppError(400, 'Individual unit tracking cannot be disabled once unit records exist.', 'VALIDATION_ERROR')
        }
      }
    }

    db.prepare(`
      UPDATE items
      SET name = ?, category = ?, description = ?, image_url = ?, unit_of_measure = ?,
          storage_location = ?, purchase_date = ?, purchase_cost = ?, low_stock_threshold = ?,
          track_individually = ?, status = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      name, category, description, imageUrl, unitOfMeasure,
      storageLocation, purchaseDate, purchaseCost, lowStockThreshold,
      trackIndividually, status, existing.id
    )

    recordAudit(db, {
      actor,
      action: status !== existing.status ? 'ITEM_STATUS_CHANGED' : 'ITEM_UPDATED',
      entityType: 'item',
      entityId: existing.item_code,
      previousValues: {
        name: existing.name,
        category: existing.category,
        storage_location: existing.storage_location,
        low_stock_threshold: existing.low_stock_threshold,
        status: existing.status,
      },
      newValues: {
        name,
        category,
        storage_location: storageLocation,
        low_stock_threshold: lowStockThreshold,
        status,
      },
      ipAddress,
    })

    return getItemDetail(db, existing.id)
  })
}

export function adjustStock(db, itemId, payload, actor, ipAddress = '') {
  const delta = requireInt(payload.delta, 'Quantity adjustment', { min: -100000, max: 100000 })
  if (delta === 0) {
    throw new AppError(400, 'Stock adjustment delta cannot be zero.', 'VALIDATION_ERROR')
  }
  const reason = requireString(payload.reason, 'Adjustment reason', { min: 3, max: 500 })
  const notes = optionalString(payload.notes, 'Notes', { max: 1000 })

  return withImmediateTransaction(db, () => {
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(Number(itemId))
    if (!item || item.is_archived) {
      throw new AppError(404, 'Active inventory item not found.', 'NOT_FOUND')
    }

    const stockBefore = computeItemStock(db, item)
    const newOnHand = stockBefore.quantity_on_hand + delta

    if (newOnHand < 0) {
      throw new AppError(400, 'Resulting quantity on hand cannot be negative.', 'INVALID_QUANTITY')
    }
    if (newOnHand < stockBefore.allocated_quantity) {
      throw new AppError(
        409,
        `Cannot reduce stock below allocated quantity (${stockBefore.allocated_quantity}). Only ${stockBefore.available_quantity} available to remove.`,
        'INSUFFICIENT_AVAILABLE_STOCK'
      )
    }

    if (item.track_individually) {
      if (delta > 0) {
        for (let i = 1; i <= delta; i++) {
          const unitCode = nextCode(db, 'units', 'unit_code', 'UNT')
          db.prepare(`
            INSERT INTO units (unit_code, item_id, qr_code, serial_number, status, location, notes)
            VALUES (?, ?, ?, ?, 'In Stock', ?, ?)
          `).run(unitCode, item.id, `LOB:UNIT:${unitCode}`, `SN-${item.item_code}-${unitCode}`, item.storage_location, reason)
        }
      } else {
        const toRetireCount = Math.abs(delta)
        const availableUnits = db.prepare(`
          SELECT id FROM units
          WHERE item_id = ? AND status = 'In Stock' AND kit_id IS NULL
          ORDER BY id DESC
          LIMIT ?
        `).all(item.id, toRetireCount)

        if (availableUnits.length < toRetireCount) {
          throw new AppError(409, 'Not enough available in-stock units to retire.', 'INSUFFICIENT_AVAILABLE_STOCK')
        }
        for (const u of availableUnits) {
          db.prepare("UPDATE units SET status = 'Retired', notes = ?, updated_at = datetime('now') WHERE id = ?").run(reason, u.id)
        }
      }
    }

    db.prepare(`
      UPDATE items SET quantity_on_hand = ?, updated_at = datetime('now') WHERE id = ?
    `).run(newOnHand, item.id)

    const txnRef = nextCode(db, 'transactions', 'transaction_ref', 'TXN', 5)
    db.prepare(`
      INSERT INTO transactions (
        transaction_ref, type, resource_type, item_id, quantity,
        staff_user_id, reason, notes
      ) VALUES (?, 'stock_adjustment', 'item', ?, ?, ?, ?, ?)
    `).run(txnRef, item.id, delta, actor.id, reason, notes)

    recordAudit(db, {
      actor,
      action: 'STOCK_ADJUSTED',
      entityType: 'item',
      entityId: item.item_code,
      quantity: delta,
      previousValues: { quantity_on_hand: stockBefore.quantity_on_hand, available: stockBefore.available_quantity },
      newValues: { quantity_on_hand: newOnHand, reason, transaction_ref: txnRef },
      ipAddress,
    })

    return getItemDetail(db, item.id)
  })
}

export function archiveItem(db, itemId, actor, ipAddress = '') {
  return withImmediateTransaction(db, () => {
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(Number(itemId))
    if (!item) {
      throw new AppError(404, 'Inventory item not found.', 'NOT_FOUND')
    }
    if (item.is_archived) {
      return getItemDetail(db, item.id)
    }

    const stock = computeItemStock(db, item)
    if (stock.allocated_quantity > 0) {
      throw new AppError(
        409,
        'Cannot archive an item while units are allocated to active projects, kits, or under repair.',
        'ITEM_IN_USE'
      )
    }

    db.prepare(`
      UPDATE items SET is_archived = 1, status = 'Retired', updated_at = datetime('now') WHERE id = ?
    `).run(item.id)

    if (item.track_individually) {
      db.prepare(`
        UPDATE units SET status = 'Retired', updated_at = datetime('now')
        WHERE item_id = ? AND status != 'Retired'
      `).run(item.id)
    }

    recordAudit(db, {
      actor,
      action: 'ITEM_ARCHIVED',
      entityType: 'item',
      entityId: item.item_code,
      previousValues: { is_archived: false, status: item.status },
      newValues: { is_archived: true, status: 'Retired' },
      ipAddress,
    })

    return getItemDetail(db, item.id)
  })
}

export function getUnitDetail(db, idOrCode) {
  const unit = db.prepare(`
    SELECT u.*, i.item_code, i.name AS item_name, i.category, i.unit_of_measure,
           k.kit_code, k.name AS kit_name
    FROM units u
    JOIN items i ON i.id = u.item_id
    LEFT JOIN kits k ON k.id = u.kit_id
    WHERE u.id = ? OR u.unit_code = ? OR u.qr_code = ?
  `).get(Number(idOrCode) || -1, String(idOrCode), String(idOrCode))

  if (!unit) {
    throw new AppError(404, 'Individual unit not found.', 'NOT_FOUND')
  }

  const assignments = db.prepare(`
    SELECT a.*, p.project_code, p.title AS project_title, p.status AS project_status,
           u.name AS responsible_user_name
    FROM assignments a
    JOIN projects p ON p.id = a.project_id
    JOIN users u ON u.id = a.responsible_user_id
    WHERE a.unit_id = ?
    ORDER BY a.id DESC
  `).all(unit.id)

  const transactions = db.prepare(`
    SELECT t.*, p.title AS project_title, staff.name AS staff_user_name, recv.name AS receiving_user_name
    FROM transactions t
    LEFT JOIN projects p ON p.id = t.project_id
    LEFT JOIN users staff ON staff.id = t.staff_user_id
    LEFT JOIN users recv ON recv.id = t.receiving_user_id
    WHERE t.unit_id = ?
    ORDER BY t.id DESC
  `).all(unit.id)

  return {
    ...unit,
    current_project: assignments.find((a) => a.status === 'Active') || null,
    assignments,
    transactions,
  }
}

export function updateUnit(db, unitId, payload, actor, ipAddress = '') {
  return withImmediateTransaction(db, () => {
    const unit = db.prepare('SELECT * FROM units WHERE id = ?').get(Number(unitId))
    if (!unit) {
      throw new AppError(404, 'Individual unit not found.', 'NOT_FOUND')
    }

    const activeAssignment = db.prepare("SELECT id FROM assignments WHERE unit_id = ? AND status = 'Active'").get(unit.id)
    if (activeAssignment && payload.status && payload.status !== unit.status) {
      throw new AppError(409, 'Unit is currently assigned to a project. Perform a Check-In first to change its status.', 'UNIT_CHECKED_OUT')
    }

    const newStatus = payload.status !== undefined ? requireEnum(payload.status, 'Unit status', ITEM_STATUSES) : unit.status
    const newLocation = payload.location !== undefined ? optionalString(payload.location, 'Location', { max: 160 }) : unit.location
    const newNotes = payload.notes !== undefined ? optionalString(payload.notes, 'Notes', { max: 1000 }) : unit.notes
    const newSerial = payload.serial_number !== undefined ? optionalString(payload.serial_number, 'Serial number', { max: 120 }) : unit.serial_number

    db.prepare(`
      UPDATE units
      SET status = ?, location = ?, notes = ?, serial_number = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(newStatus, newLocation, newNotes, newSerial, unit.id)

    if (newStatus === 'Retired' && unit.status !== 'Retired') {
      db.prepare('UPDATE items SET quantity_on_hand = MAX(0, quantity_on_hand - 1), updated_at = datetime(\'now\') WHERE id = ?').run(unit.item_id)
    } else if (unit.status === 'Retired' && newStatus !== 'Retired') {
      db.prepare('UPDATE items SET quantity_on_hand = quantity_on_hand + 1, updated_at = datetime(\'now\') WHERE id = ?').run(unit.item_id)
    }

    recordAudit(db, {
      actor,
      action: newStatus !== unit.status ? 'UNIT_STATUS_CHANGED' : 'UNIT_UPDATED',
      entityType: 'unit',
      entityId: unit.unit_code,
      previousValues: { status: unit.status, location: unit.location },
      newValues: { status: newStatus, location: newLocation },
      ipAddress,
    })

    return getUnitDetail(db, unit.id)
  })
}

export function resolveQrCode(db, rawCode) {
  const code = requireString(rawCode, 'QR Code', { min: 2, max: 200 })

  const kit = db.prepare('SELECT id, kit_code, name FROM kits WHERE qr_code = ? OR kit_code = ?').get(code, code)
  if (kit) {
    return { type: 'kit', id: kit.id, code: kit.kit_code, name: kit.name, route: `/kits/${kit.id}` }
  }

  const unit = db.prepare('SELECT id, unit_code, item_id FROM units WHERE qr_code = ? OR unit_code = ?').get(code, code)
  if (unit) {
    return { type: 'unit', id: unit.id, code: unit.unit_code, item_id: unit.item_id, route: `/units/${unit.id}` }
  }

  const item = db.prepare('SELECT id, item_code, name FROM items WHERE item_code = ?').get(code)
  if (item) {
    return { type: 'item', id: item.id, code: item.item_code, name: item.name, route: `/inventory/${item.id}` }
  }

  throw new AppError(404, `No kit, unit, or item matched QR/code "${code}".`, 'QR_NOT_FOUND')
}
