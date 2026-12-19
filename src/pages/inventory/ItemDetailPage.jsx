import React, { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Edit,
  SlidersHorizontal,
  Archive,
  QrCode,
  AlertTriangle,
  Package,
} from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useCachedQuery } from '../../hooks/useCachedQuery'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { formatCurrency, formatDate, formatDateTime, hasStaffAccess, isAdmin } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ErrorState, LoadingSpinner } from '../../components/common/EmptyState'
import { ConfirmDialog, Modal } from '../../components/common/Modal'
import { QRCodeModal } from '../../components/common/QRCodeModal'

export function ItemDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { isOnline } = useNetwork()
  const toast = useToast()

  const staff = hasStaffAccess(user)
  const admin = isAdmin(user)

  const { data: item, loading, error, refetch } = useCachedQuery(`/api/inventory/${id}`, `item_${id}`)

  const [adjustOpen, setAdjustOpen] = useState(false)
  const [adjustDelta, setAdjustDelta] = useState('')
  const [adjustReason, setAdjustReason] = useState('')
  const [adjustNotes, setAdjustNotes] = useState('')
  const [adjusting, setAdjusting] = useState(false)

  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archiving, setArchiving] = useState(false)

  const [qrUnit, setQrUnit] = useState(null)

  if (loading && !item) return <LoadingSpinner label="Loading item details..." />
  if (error && !item) return <ErrorState message={error} onRetry={refetch} />
  if (!item) return null

  const handleAdjustSubmit = async (e) => {
    e.preventDefault()
    if (adjusting || !isOnline) return
    setAdjusting(true)
    try {
      await apiRequest(`/api/inventory/${item.id}/adjust`, {
        method: 'POST',
        body: {
          delta: Number(adjustDelta),
          reason: adjustReason.trim(),
          notes: adjustNotes.trim(),
        },
      })
      toast.success('Stock quantity adjusted and logged.')
      setAdjustOpen(false)
      setAdjustDelta('')
      setAdjustReason('')
      setAdjustNotes('')
      refetch()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setAdjusting(false)
    }
  }

  const handleArchive = async () => {
    setArchiving(true)
    try {
      await apiRequest(`/api/inventory/${item.id}`, { method: 'DELETE' })
      toast.success(`Item ${item.item_code} archived.`)
      setArchiveOpen(false)
      navigate('/inventory')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setArchiving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            to="/inventory"
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 mt-0.5"
            aria-label="Back to inventory"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{item.name}</h1>
              <StatusBadge value={item.is_archived ? 'Retired' : item.status} />
              {item.is_low_stock && <StatusBadge value="Low Stock" />}
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              <span className="font-mono">{item.item_code}</span> · {item.category} · {item.storage_location || 'No storage location set'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {staff && !item.is_archived && (
            <>
              <button
                type="button"
                onClick={() => setAdjustOpen(true)}
                disabled={!isOnline}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
              >
                <SlidersHorizontal className="w-4 h-4" />
                Adjust Stock
              </button>
              <Link
                to={`/inventory/${item.id}/edit`}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 ${
                  !isOnline ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <Edit className="w-4 h-4" />
                Edit Item
              </Link>
            </>
          )}
          {admin && !item.is_archived && (
            <button
              type="button"
              onClick={() => setArchiveOpen(true)}
              disabled={!isOnline}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-sm font-medium hover:bg-rose-100 disabled:opacity-50"
            >
              <Archive className="w-4 h-4" />
              Archive
            </button>
          )}
        </div>
      </div>

      {/* Stock Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">On-Hand</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{item.quantity_on_hand}</p>
          <p className="text-xs text-slate-400 mt-0.5">{item.unit_of_measure}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Allocated</p>
          <p className="text-2xl font-bold text-indigo-700 tabular-nums mt-1">{item.allocated_quantity}</p>
          <p className="text-xs text-slate-400 mt-0.5">
            {item.allocated_to_kits} kits · {item.allocated_to_projects} projects
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Available</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${item.is_low_stock ? 'text-rose-700' : 'text-emerald-700'}`}>
            {item.available_quantity}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Threshold: {item.low_stock_threshold}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Under Repair</p>
          <p className="text-2xl font-bold text-orange-700 tabular-nums mt-1">{item.under_repair_quantity}</p>
          <p className="text-xs text-slate-400 mt-0.5">Unavailable for checkout</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Purchase Info</p>
          <p className="text-sm font-semibold text-slate-900 mt-1.5">{formatCurrency(item.purchase_cost)}</p>
          <p className="text-xs text-slate-500 mt-0.5">{formatDate(item.purchase_date)}</p>
        </div>
      </div>

      {/* Description & Image */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row gap-5">
        {item.image_url ? (
          <img src={item.image_url} alt={item.name} className="w-28 h-28 rounded-xl object-cover border border-slate-200 shrink-0" />
        ) : (
          <div className="w-28 h-28 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
            <Package className="w-8 h-8" />
          </div>
        )}
        <div className="space-y-2 text-sm">
          <h2 className="font-semibold text-slate-900">Item Specification</h2>
          <p className="text-slate-600 leading-relaxed">{item.description || 'No description provided.'}</p>
          <div className="flex flex-wrap gap-4 text-xs text-slate-500 pt-1">
            <span>Tracking Mode: <strong>{item.track_individually ? 'Individual Physical Units' : 'Bulk Quantity'}</strong></span>
            <span>Created: {formatDateTime(item.created_at)}</span>
            <span>Updated: {formatDateTime(item.updated_at)}</span>
          </div>
        </div>
      </div>

      {/* Individual Units Table */}
      {item.track_individually && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Individual Physical Units ({item.units?.length || 0})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-2.5 px-4">Unit ID</th>
                  <th className="py-2.5 px-4">Serial</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Location / Kit / Project</th>
                  <th className="py-2.5 px-4 text-right">QR Label</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(item.units || []).map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-medium">
                      <Link to={`/units/${u.id}`} className="text-teal-700 hover:underline">
                        {u.unit_code}
                      </Link>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{u.serial_number || '—'}</td>
                    <td className="py-2.5 px-4">
                      <StatusBadge value={u.status} />
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 text-xs">
                      {u.kit_name ? (
                        <Link to={`/kits/${u.kit_id}`} className="text-indigo-700 hover:underline font-medium">
                          Inside {u.kit_name} ({u.kit_code})
                        </Link>
                      ) : u.active_project_title ? (
                        <Link to={`/projects/${u.active_project_id}`} className="text-indigo-700 hover:underline font-medium">
                          Project: {u.active_project_title}
                        </Link>
                      ) : (
                        u.location || 'Store'
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setQrUnit(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        QR
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Kit Allocations & Project History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Allocated Inside Physical Kits</h2>
          </div>
          {(item.kit_allocations || []).length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Not currently allocated to any physical kit.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {item.kit_allocations.map((ka) => (
                <li key={ka.kit_id} className="px-5 py-3 flex items-center justify-between">
                  <div>
                    <Link to={`/kits/${ka.kit_id}`} className="font-medium text-teal-700 hover:underline">
                      {ka.kit_name} ({ka.kit_code})
                    </Link>
                    <p className="text-xs text-slate-500">{ka.location || 'No location'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums">{ka.quantity} {item.unit_of_measure}</span>
                    <StatusBadge value={ka.kit_status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Current & Past Project Assignments</h2>
          </div>
          {(item.assignments || []).length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No project assignment history yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {item.assignments.map((a) => (
                <li key={a.id} className="px-5 py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link to={`/projects/${a.project_id}`} className="font-medium text-slate-900 hover:text-teal-700 truncate block">
                      {a.project_title}
                    </Link>
                    <p className="text-xs text-slate-500">
                      Responsible: {a.responsible_user_name} · {formatDate(a.checked_out_at)}
                      {a.unit_code ? ` · ${a.unit_code}` : ` · Qty ${a.quantity_assigned}`}
                    </p>
                  </div>
                  <StatusBadge value={a.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Transaction History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Stock & Transaction History</h2>
        </div>
        {(item.transactions || []).length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No transactions recorded for this item.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 uppercase">
                  <th className="py-2.5 px-4">Ref</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Qty</th>
                  <th className="py-2.5 px-4">Project / Reason</th>
                  <th className="py-2.5 px-4">Staff</th>
                  <th className="py-2.5 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {item.transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-4 font-mono">{t.transaction_ref}</td>
                    <td className="py-2.5 px-4 font-medium uppercase">{t.type.replace('_', ' ')}</td>
                    <td className="py-2.5 px-4 font-semibold tabular-nums">{t.quantity}</td>
                    <td className="py-2.5 px-4 text-slate-600">{t.project_title || t.reason || '—'}</td>
                    <td className="py-2.5 px-4 text-slate-600">{t.staff_user_name}</td>
                    <td className="py-2.5 px-4 text-slate-500">{formatDateTime(t.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Stock Adjustment Modal */}
      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="Adjust Stock Quantity"
        subtitle={`Current On-Hand: ${item.quantity_on_hand} · Available: ${item.available_quantity}`}
      >
        <form onSubmit={handleAdjustSubmit} className="space-y-4">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>Every stock adjustment requires a clear reason and is permanently recorded in the audit log.</span>
          </div>
          <div>
            <label htmlFor="adj-delta" className="block text-sm font-medium text-slate-700">
              Quantity Change (+ to add, - to write off) <span className="text-rose-600">*</span>
            </label>
            <input
              id="adj-delta"
              type="number"
              required
              value={adjustDelta}
              onChange={(e) => setAdjustDelta(e.target.value)}
              placeholder="e.g. 5 or -2"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="adj-reason" className="block text-sm font-medium text-slate-700">
              Mandatory Reason <span className="text-rose-600">*</span>
            </label>
            <input
              id="adj-reason"
              type="text"
              required
              minLength={3}
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="e.g. New purchase batch #2026-12 or Damaged in storage"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="adj-notes" className="block text-sm font-medium text-slate-700">
              Additional Notes
            </label>
            <textarea
              id="adj-notes"
              rows={2}
              value={adjustNotes}
              onChange={(e) => setAdjustNotes(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjustOpen(false)}
              className="px-3.5 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adjusting}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {adjusting ? 'Saving...' : 'Confirm Adjustment'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        onConfirm={handleArchive}
        loading={archiving}
        destructive
        title="Archive Inventory Item"
        message={`Are you sure you want to archive "${item.name}" (${item.item_code})? Historical project and transaction records will be preserved.`}
        confirmLabel="Archive Item"
      />

      {qrUnit && (
        <QRCodeModal
          open={Boolean(qrUnit)}
          onClose={() => setQrUnit(null)}
          title={`${item.name} — ${qrUnit.unit_code}`}
          subtitle={qrUnit.serial_number || 'Individual Physical Unit'}
          code={qrUnit.unit_code}
          qrValue={qrUnit.qr_code}
        />
      )}
    </div>
  )
}
