import { nextCode, withImmediateTransaction } from '../db/connection.js'
import { recordAudit } from './audit.service.js'
import { listItems } from './inventory.service.js'
import { AppError } from '../utils/validation.js'

const CSV_EXPORT_COLUMNS = [
  'item_code',
  'name',
  'category',
  'description',
  'unit_of_measure',
  'quantity_on_hand',
  'allocated_quantity',
  'available_quantity',
  'storage_location',
  'purchase_date',
  'purchase_cost',
  'low_stock_threshold',
  'track_individually',
  'status',
]

export function escapeCsvCell(value) {
  if (value === null || value === undefined) return ''
  const str = String(value)
  // Prevent CSV formula injection when opened in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

export function toCsv(headers, rows) {
  const headerLine = headers.map(escapeCsvCell).join(',')
  const bodyLines = rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(','))
  return [headerLine, ...bodyLines].join('\r\n')
}

export function exportInventoryCsv(db, filters = {}) {
  const { items } = listItems(db, { ...filters, page: 1, limit: 10000 })
  return toCsv(CSV_EXPORT_COLUMNS, items)
}

export function parseCsv(csvText) {
  if (typeof csvText !== 'string' || !csvText.trim()) {
    throw new AppError(400, 'CSV content is empty.', 'EMPTY_CSV')
  }
  const cleanText = csvText.replace(/^\uFEFF/, '')
  const rows = []
  let currentRow = []
  let currentField = ''
  let inQuotes = false

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i]
    const next = cleanText[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentField += ch
      }
    } else {
      if (ch === '"') {
        inQuotes = true
      } else if (ch === ',') {
        currentRow.push(currentField.trim())
        currentField = ''
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField.trim())
        rows.push(currentRow)
        currentRow = []
        currentField = ''
        i++
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField.trim())
        rows.push(currentRow)
        currentRow = []
        currentField = ''
      } else {
        currentField += ch
      }
    }
  }

  if (inQuotes) {
    throw new AppError(400, 'Malformed CSV: unclosed quote detected.', 'MALFORMED_CSV')
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim())
    rows.push(currentRow)
  }

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell !== ''))
  if (nonEmptyRows.length < 2) {
    throw new AppError(400, 'CSV must contain a header row and at least one data row.', 'INVALID_CSV')
  }

  const headers = nonEmptyRows[0].map((h) => h.toLowerCase().trim())
  const records = nonEmptyRows.slice(1).map((cells, idx) => {
    const obj = { _rowNumber: idx + 2 }
    headers.forEach((h, colIdx) => {
      obj[h] = cells[colIdx] ?? ''
    })
    return obj
  })

  return { headers, records }
}

export function importInventoryCsv(db, csvText, actor, ipAddress = '') {
  const { headers, records } = parseCsv(csvText)
  const requiredHeaders = ['name', 'category', 'quantity_on_hand']
  const missingHeaders = requiredHeaders.filter((h) => !headers.includes(h))
  if (missingHeaders.length > 0) {
    throw new AppError(
      400,
      `CSV is missing required column(s): ${missingHeaders.join(', ')}.`,
      'INVALID_CSV_HEADERS'
    )
  }

  const errors = []
  const seenCodes = new Set()
  const seenNames = new Set()
  const validatedRows = []

  const existingCodes = new Set(db.prepare('SELECT item_code FROM items').all().map((r) => r.item_code.toUpperCase()))
  const existingNames = new Set(db.prepare('SELECT LOWER(name) AS lname FROM items WHERE is_archived = 0').all().map((r) => r.lname))

  for (const row of records) {
    const rowErrors = []
    const name = (row.name || '').trim()
    const category = (row.category || '').trim()
    const itemCode = (row.item_code || '').trim().toUpperCase()
    const qtyRaw = row.quantity_on_hand
    const qty = Number(qtyRaw)
    const thresholdRaw = row.low_stock_threshold === '' || row.low_stock_threshold === undefined ? 5 : Number(row.low_stock_threshold)
    const costRaw = row.purchase_cost === '' || row.purchase_cost === undefined ? null : Number(row.purchase_cost)
    const trackRaw = String(row.track_individually || '').toLowerCase()
    const trackIndividually = trackRaw === 'true' || trackRaw === '1' || trackRaw === 'yes' ? 1 : 0
    const purchaseDate = (row.purchase_date || '').trim() || null

    if (name.length < 2 || name.length > 160) {
      rowErrors.push('Name must be between 2 and 160 characters')
    } else if (seenNames.has(name.toLowerCase()) || existingNames.has(name.toLowerCase())) {
      rowErrors.push(`Duplicate item name "${name}"`)
    }

    if (category.length < 2 || category.length > 100) {
      rowErrors.push('Category must be between 2 and 100 characters')
    }

    if (itemCode) {
      if (seenCodes.has(itemCode) || existingCodes.has(itemCode)) {
        rowErrors.push(`Duplicate item_code "${itemCode}"`)
      }
      seenCodes.add(itemCode)
    }

    if (!Number.isInteger(qty) || qty < 0 || qty > 100000) {
      rowErrors.push('quantity_on_hand must be a whole non-negative integer')
    }

    if (!Number.isInteger(thresholdRaw) || thresholdRaw < 0 || thresholdRaw > 100000) {
      rowErrors.push('low_stock_threshold must be a whole non-negative integer')
    }

    if (costRaw !== null && (!Number.isFinite(costRaw) || costRaw < 0)) {
      rowErrors.push('purchase_cost must be a non-negative number')
    }

    if (purchaseDate && !/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      rowErrors.push('purchase_date must be YYYY-MM-DD')
    }

    if (name) seenNames.add(name.toLowerCase())

    if (rowErrors.length > 0) {
      errors.push({ row: row._rowNumber, errors: rowErrors })
    } else {
      validatedRows.push({
        item_code: itemCode || null,
        name,
        category,
        description: (row.description || '').slice(0, 2000),
        unit_of_measure: (row.unit_of_measure || 'pcs').slice(0, 40) || 'pcs',
        quantity_on_hand: qty,
        storage_location: (row.storage_location || '').slice(0, 160),
        purchase_date: purchaseDate,
        purchase_cost: costRaw,
        low_stock_threshold: thresholdRaw,
        track_individually: trackIndividually,
      })
    }
  }

  // Never perform partial imports when any row has validation errors
  if (errors.length > 0) {
    return {
      imported: false,
      total_rows: records.length,
      imported_count: 0,
      error_count: errors.length,
      errors,
    }
  }

  return withImmediateTransaction(db, () => {
    const createdCodes = []
    for (const r of validatedRows) {
      const code = r.item_code || nextCode(db, 'items', 'item_code', 'ITM')
      const res = db.prepare(`
        INSERT INTO items (
          item_code, name, category, description, unit_of_measure,
          quantity_on_hand, storage_location, purchase_date, purchase_cost,
          low_stock_threshold, track_individually, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'In Stock', ?)
      `).run(
        code, r.name, r.category, r.description, r.unit_of_measure,
        r.quantity_on_hand, r.storage_location, r.purchase_date, r.purchase_cost,
        r.low_stock_threshold, r.track_individually, actor.id
      )
      const itemId = Number(res.lastInsertRowid)
      if (r.track_individually && r.quantity_on_hand > 0) {
        for (let i = 1; i <= r.quantity_on_hand; i++) {
          const unitCode = nextCode(db, 'units', 'unit_code', 'UNT')
          db.prepare(`
            INSERT INTO units (unit_code, item_id, qr_code, serial_number, status, location)
            VALUES (?, ?, ?, ?, 'In Stock', ?)
          `).run(unitCode, itemId, `LOB:UNIT:${unitCode}`, `SN-${code}-${String(i).padStart(3, '0')}`, r.storage_location)
        }
      }
      createdCodes.push(code)
    }

    recordAudit(db, {
      actor,
      action: 'INVENTORY_CSV_IMPORTED',
      entityType: 'item',
      entityId: 'csv_import',
      quantity: validatedRows.length,
      newValues: { imported_count: validatedRows.length, item_codes: createdCodes },
      ipAddress,
    })

    return {
      imported: true,
      total_rows: records.length,
      imported_count: validatedRows.length,
      error_count: 0,
      errors: [],
      item_codes: createdCodes,
    }
  })
}
