import React, { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, QrCode, Save } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useCachedQuery } from '../../hooks/useCachedQuery'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { formatDate, formatDateTime, hasStaffAccess } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ErrorState, LoadingSpinner } from '../../components/common/EmptyState'
import { QRCodeModal } from '../../components/common/QRCodeModal'

export function UnitDetailPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const { isOnline } = useNetwork()
  const toast = useToast()
  const staff = hasStaffAccess(user)

  const { data: unit, loading, error, refetch } = useCachedQuery(`/api/inventory/units/${id}`, `unit_${id}`)
  const [qrOpen, setQrOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [status, setStatus] = useState('')
  const [location, setLocation] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  if (loading && !unit) return <LoadingSpinner label="Loading unit details..." />
  if (error && !unit) return <ErrorState message={error} onRetry={refetch} />
  if (!unit) return null

  const startEdit = () => {
    setStatus(unit.status)
    setLocation(unit.location || '')
    setNotes(unit.notes || '')
    setEditing(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (saving || !isOnline) return
    setSaving(true)
    try {
      await apiRequest(`/api/inventory/units/${unit.id}`, {
        method: 'PATCH',
        body: { status, location, notes },
      })
      toast.success(`Unit ${unit.unit_code} updated.`)
      setEditing(false)
      refetch()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            to={`/inventory/${unit.item_id}`}
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 mt-0.5"
            aria-label="Back to parent item"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 font-mono">{unit.unit_code}</h1>
              <StatusBadge value={unit.status} />
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              Parent Item:{' '}
              <Link to={`/inventory/${unit.item_id}`} className="font-medium text-teal-700 hover:underline">
                {unit.item_name} ({unit.item_code})
              </Link>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
          >
            <QrCode className="w-4 h-4" />
            QR Label
          </button>
          {staff && !editing && (
            <button
              type="button"
              onClick={startEdit}
              disabled={!isOnline}
              className="px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
            >
              Update Unit
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Serial / QR Value</p>
          <p className="text-sm font-mono font-semibold text-slate-900 mt-1">{unit.serial_number || '—'}</p>
          <p className="text-xs font-mono text-slate-500 mt-0.5">{unit.qr_code}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Location / Kit</p>
          <p className="text-sm font-semibold text-slate-900 mt-1">{unit.location || 'Store'}</p>
          {unit.kit_id && (
            <Link to={`/kits/${unit.kit_id}`} className="text-xs text-teal-700 hover:underline mt-0.5 block">
              Allocated to {unit.kit_name} ({unit.kit_code})
            </Link>
          )}
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Current Project</p>
          {unit.current_project ? (
            <>
              <Link to={`/projects/${unit.current_project.project_id}`} className="text-sm font-semibold text-teal-700 hover:underline mt-1 block">
                {unit.current_project.project_title}
              </Link>
              <p className="text-xs text-slate-500 mt-0.5">
                Holder: {unit.current_project.responsible_user_name}
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-600 mt-1">Not assigned to an active project</p>
          )}
        </div>
      </div>

      {editing && (
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Update Unit Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="unit-status" className="block text-xs font-medium text-slate-700">Status</label>
              <select
                id="unit-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="In Stock">In Stock</option>
                <option value="Under Repair">Under Repair</option>
                <option value="Lost/Damaged">Lost/Damaged</option>
                <option value="Retired">Retired</option>
              </select>
            </div>
            <div>
              <label htmlFor="unit-loc" className="block text-xs font-medium text-slate-700">Location</label>
              <input
                id="unit-loc"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="unit-notes" className="block text-xs font-medium text-slate-700">Notes</label>
              <textarea
                id="unit-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Unit'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Project History</h2>
          </div>
          {(unit.assignments || []).length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No past or current project assignments.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {unit.assignments.map((a) => (
                <li key={a.id} className="px-5 py-3 flex items-center justify-between gap-2">
                  <div>
                    <Link to={`/projects/${a.project_id}`} className="font-medium text-slate-900 hover:text-teal-700">
                      {a.project_title}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {a.responsible_user_name} · Out {formatDate(a.checked_out_at)}
                      {a.returned_at ? ` · Returned ${formatDate(a.returned_at)}` : ''}
                    </p>
                  </div>
                  <StatusBadge value={a.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Unit Event Log</h2>
          </div>
          {(unit.transactions || []).length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No unit events recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {unit.transactions.map((t) => (
                <li key={t.id} className="px-5 py-3 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold uppercase text-slate-800">{t.type.replace('_', ' ')}</span>
                    <p className="text-slate-500 mt-0.5">
                      {t.project_title || 'Store'} · Staff: {t.staff_user_name}
                    </p>
                  </div>
                  <span className="text-slate-400">{formatDateTime(t.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <QRCodeModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        title={`${unit.item_name} (${unit.unit_code})`}
        subtitle={unit.serial_number || 'Individual Unit'}
        code={unit.unit_code}
        qrValue={unit.qr_code}
      />
    </div>
  )
}
