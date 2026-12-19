export function recordAudit(db, {
  actor = null,
  action,
  entityType,
  entityId,
  quantity = null,
  previousValues = null,
  newValues = null,
  projectId = null,
  authorizingUserId = null,
  ipAddress = '',
}) {
  const actorId = actor?.id ?? null
  const actorName = actor?.name || 'System'
  const actorRole = actor?.role || 'System'

  db.prepare(`
    INSERT INTO audit_logs (
      actor_id, actor_name, actor_role, action, entity_type, entity_id,
      quantity, previous_values, new_values, project_id, authorizing_user_id, ip_address
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    actorId,
    actorName,
    actorRole,
    action,
    entityType,
    String(entityId),
    quantity,
    previousValues !== null ? JSON.stringify(previousValues) : null,
    newValues !== null ? JSON.stringify(newValues) : null,
    projectId,
    authorizingUserId,
    ipAddress || ''
  )
}

export function queryAuditLogs(db, filters = {}) {
  const conditions = []
  const params = []

  if (filters.search) {
    conditions.push('(a.actor_name LIKE ? OR a.action LIKE ? OR a.entity_type LIKE ? OR a.entity_id LIKE ? OR a.new_values LIKE ? OR a.previous_values LIKE ?)')
    const like = `%${filters.search.trim()}%`
    params.push(like, like, like, like, like, like)
  }
  if (filters.actorId) {
    conditions.push('a.actor_id = ?')
    params.push(Number(filters.actorId))
  }
  if (filters.action) {
    conditions.push('a.action = ?')
    params.push(filters.action)
  }
  if (filters.entityType) {
    conditions.push('a.entity_type = ?')
    params.push(filters.entityType)
  }
  if (filters.dateFrom) {
    conditions.push('date(a.created_at) >= date(?)')
    params.push(filters.dateFrom)
  }
  if (filters.dateTo) {
    conditions.push('date(a.created_at) <= date(?)')
    params.push(filters.dateTo)
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const limit = Math.min(500, Math.max(1, Number(filters.limit) || 25))
  const offset = Math.max(0, Number(filters.offset) || 0)

  const totalRow = db.prepare(`SELECT COUNT(*) AS count FROM audit_logs a ${whereClause}`).get(...params)

  const rows = db.prepare(`
    SELECT
      a.*,
      p.title AS project_title,
      p.project_code,
      auth_u.name AS authorizing_user_name
    FROM audit_logs a
    LEFT JOIN projects p ON p.id = a.project_id
    LEFT JOIN users auth_u ON auth_u.id = a.authorizing_user_id
    ${whereClause}
    ORDER BY a.id DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset)

  return {
    rows: rows.map((row) => ({
      ...row,
      previous_values: row.previous_values ? safeJsonParse(row.previous_values) : null,
      new_values: row.new_values ? safeJsonParse(row.new_values) : null,
    })),
    total: totalRow.count,
  }
}

function safeJsonParse(str) {
  try {
    return JSON.parse(str)
  } catch {
    return str
  }
}
