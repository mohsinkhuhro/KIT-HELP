export function formatDate(value) {
  if (!value) return '—'
  const normalized = value.includes('T') || value.length === 10
    ? value
    : value.replace(' ', 'T') + 'Z'
  const d = new Date(normalized)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatDateTime(value) {
  if (!value) return '—'
  const normalized = value.includes('T')
    ? value
    : value.includes(' ')
      ? value.replace(' ', 'T') + 'Z'
      : value
  const d = new Date(normalized)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatCurrency(value) {
  if (value === null || value === undefined || value === '') return '—'
  const num = Number(value)
  if (!Number.isFinite(num)) return '—'
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(num)
}

export function hasStaffAccess(user) {
  if (!user) return false
  return user.role === 'Admin' || user.role === 'Staff' || Boolean(user.has_staff_privileges)
}

export function isAdmin(user) {
  return user?.role === 'Admin'
}

export function canViewAuditLog(user) {
  return user?.role === 'Admin' || user?.role === 'Manager'
}

export function canExportCsv(user) {
  return user?.role === 'Admin' || user?.role === 'Staff' || user?.role === 'Manager'
}
