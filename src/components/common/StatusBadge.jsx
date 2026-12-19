import React from 'react'

const STATUS_STYLES = {
  // Inventory & Kit Statuses
  'In Stock': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Complete: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Active: 'bg-teal-50 text-teal-800 border-teal-200',
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Approved: 'bg-teal-50 text-teal-800 border-teal-200',
  Fulfilled: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Returned: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Completed: 'bg-slate-100 text-slate-700 border-slate-200',
  'Checked Out': 'bg-blue-50 text-blue-800 border-blue-200',
  'In Project': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Retained: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Incomplete: 'bg-amber-50 text-amber-800 border-amber-200',
  'Missing Parts': 'bg-amber-50 text-amber-800 border-amber-200',
  'Under Repair': 'bg-orange-50 text-orange-800 border-orange-200',
  Overdue: 'bg-rose-50 text-rose-800 border-rose-200',
  'Low Stock': 'bg-rose-50 text-rose-800 border-rose-200',
  'Lost/Damaged': 'bg-rose-50 text-rose-800 border-rose-200',
  Lost: 'bg-rose-50 text-rose-800 border-rose-200',
  Declined: 'bg-rose-50 text-rose-800 border-rose-200',
  deactivated: 'bg-rose-50 text-rose-800 border-rose-200',
  Consumed: 'bg-slate-100 text-slate-700 border-slate-200',
  Cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
  Retired: 'bg-slate-100 text-slate-600 border-slate-200',
  // Roles
  Admin: 'bg-slate-900 text-white border-slate-900',
  Staff: 'bg-teal-700 text-white border-teal-700',
  Manager: 'bg-sky-700 text-white border-sky-700',
  Member: 'bg-slate-100 text-slate-800 border-slate-300',
}

export function StatusBadge({ value, className = '' }) {
  if (!value) return null
  const label = value === 'active' ? 'Active' : value === 'pending' ? 'Pending' : value === 'deactivated' ? 'Deactivated' : value
  const style = STATUS_STYLES[value] || 'bg-slate-100 text-slate-700 border-slate-200'
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap ${style} ${className}`}
    >
      {label}
    </span>
  )
}
