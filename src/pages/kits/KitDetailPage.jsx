import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, QrCode, Plus, Minus, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useCachedQuery } from '../../hooks/useCachedQuery'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { formatDate, formatDateTime, hasStaffAccess } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ErrorState, LoadingSpinner } from '../../components/common/EmptyState'
import { Modal } from '../../components/common/Modal'
import { QRCodeModal } from '../../components/common/QRCodeModal'

export function KitDetailPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const { isOnline } = useNetwork()
  const toast = useToast()
  const staff = hasStaffAccess(user)

  const { data: kit, loading, error, refetch } = useCachedQuery(`/api/kits/${id}`, `kit_${id}`)
  const [inventoryItems, setInventoryItems] = useState([])

  const [qrOpen, setQrOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [addItemId, setAddItemId] = useState('')
  const [addQty, setAddQty] = useState(1)
  const [mutating, setMutating] = useState(false)

  useEffect(() => {
    if (!staff || !navigator.onLine) return
    apiRequest('/api/inventory?limit=500')
      .then((res) => setInventoryItems(res.data?.items || []))
      .catch(() => {})
  }, [staff])

  if (loading && !kit) return <LoadingSpinner label="Loading kit details..." />
  if (error && !kit) return <ErrorState message={error} onRetry={refetch} />
  if (!kit) return null

  const handleAddContent = async (e) => {
    e.preventDefault()
    if (mutating || !isOnline) return
    setMutating(true)
    try {
      await apiRequest(`/api/kits/${kit.id}/contents`, {
        method: 'POST',
        body: { item_id: Number(addItemId), quantity: Number(addQty) },
      })
      toast.success('Added components to kit.')
      setAddOpen(false)
      refetch()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setMutating(false)
    }
  }

  const handleRemoveUnit = async (itemId, qty) => {
    if (mutating || !isOnline) return
    setMutating(true)
    try {
      await apiRequest(`/api/kits/${kit.id}/contents`, {
        method: 'DELETE',
        body: { item_id: itemId, quantity: qty },
      })
      toast.success('Removed component from kit and returned to available stock.')
      refetch()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setMutating(false)
    }
  }

  const handleStatusChange = async (newStatus) => {
    if (mutating || !isOnline) return
    setMutating(true)
    try {
      await apiRequest(`/api/kits/${kit.id}`, {
        method: 'PUT',
        body: { status: newStatus },
      })
      toast.success(`Kit status updated to ${newStatus}.`)
      refetch()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setMutating(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link to="/kits" className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 mt-0.5">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{kit.name}</h1>
              <StatusBadge value={kit.status} />
              <StatusBadge value={kit.completeness} />
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              <span className="font-mono">{kit.kit_code}</span> · Template: {kit.template_name} · {kit.location || 'No location'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
          >
            <QrCode className="w-4 h-4" />
            Print QR Label
          </button>
          {staff && kit.status !== 'In Project' && kit.status !== 'Retired' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setAddItemId(kit.missing_parts?.[0]?.item_id || inventoryItems[0]?.id || '')
                  setAddQty(kit.missing_parts?.[0]?.missing_quantity || 1)
                  setAddOpen(true)
                }}
                disabled={!isOnline}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                Add Contents
              </button>
              <select
                value={kit.status}
                onChange={(e) => handleStatusChange(e.target.value)}
                disabled={!isOnline || mutating}
                aria-label="Change kit status"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50"
              >
                <option value="In Stock">Status: In Stock</option>
                <option value="Incomplete">Status: Incomplete</option>
                <option value="Under Repair">Status: Under Repair</option>
                <option value="Retired">Status: Retired</option>
              </select>
            </>
          )}
        </div>
      </div>

      {/* Completeness Alert */}
      {kit.completeness === 'Missing Parts' ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-sm text-amber-950">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Missing Parts Detected</p>
            <p className="text-xs text-amber-900 mt-1">
              {kit.missing_parts.map((m) => `${m.name}: needs ${m.missing_quantity} more (${m.actual_quantity}/${m.required_quantity})`).join(' · ')}
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-sm text-emerald-950">
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
          <span>All required template components are present and accounted for ({kit.actual_matched_total}/{kit.required_total}).</span>
        </div>
      )}

      {/* Contents Checklist */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Kit Contents vs Template Requirements</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                <th className="py-2.5 px-4">Component</th>
                <th className="py-2.5 px-4 text-right">Required</th>
                <th className="py-2.5 px-4 text-right">Actual</th>
                <th className="py-2.5 px-4 text-right">Missing</th>
                {staff && kit.status !== 'In Project' && <th className="py-2.5 px-4 text-right">Adjust</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(kit.checklist || []).map((row) => (
                <tr key={row.item_id} className={row.missing_quantity > 0 ? 'bg-amber-50/40' : ''}>
                  <td className="py-3 px-4">
                    <Link to={`/inventory/${row.item_id}`} className="font-medium text-slate-900 hover:text-teal-700">
                      {row.name}
                    </Link>
                    <p className="text-xs font-mono text-slate-500">{row.item_code}</p>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-slate-600">{row.required_quantity}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-900">{row.actual_quantity}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-semibold">
                    {row.missing_quantity > 0 ? (
                      <span className="text-rose-700">-{row.missing_quantity}</span>
                    ) : (
                      <span className="text-emerald-700">0</span>
                    )}
                  </td>
                  {staff && kit.status !== 'In Project' && (
                    <td className="py-3 px-4 text-right">
                      {row.actual_quantity > 0 && (
                        <button
                          type="button"
                          disabled={!isOnline || mutating}
                          onClick={() => handleRemoveUnit(row.item_id, 1)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          title="Remove 1 unit from kit"
                        >
                          <Minus className="w-3 h-3" /> 1
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Linked Physical Units & Project History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Tracked Physical Units Inside Kit</h2>
          </div>
          {(kit.linked_units || []).length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No individually tracked serial units linked to this kit.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {kit.linked_units.map((u) => (
                <li key={u.id} className="px-5 py-3 flex items-center justify-between">
                  <div>
                    <Link to={`/units/${u.id}`} className="font-mono font-medium text-teal-700 hover:underline">
                      {u.unit_code}
                    </Link>
                    <p className="text-xs text-slate-500">{u.item_name} · {u.serial_number}</p>
                  </div>
                  <StatusBadge value={u.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Current & Past Project History</h2>
          </div>
          {(kit.assignments || []).length === 0 ? (
            <p className="p-5 text-sm text-slate-500">This kit has not been checked out to any project yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {kit.assignments.map((a) => (
                <li key={a.id} className="px-5 py-3 flex items-center justify-between gap-2">
                  <div>
                    <Link to={`/projects/${a.project_id}`} className="font-medium text-slate-900 hover:text-teal-700">
                      {a.project_title}
                    </Link>
                    <p className="text-xs text-slate-500">
                      Holder: {a.responsible_user_name} · {formatDate(a.checked_out_at)}
                    </p>
                  </div>
                  <StatusBadge value={a.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Add Contents Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Component to Kit">
        <form onSubmit={handleAddContent} className="space-y-4">
          <div>
            <label htmlFor="kit-add-item" className="block text-sm font-medium text-slate-700">
              Inventory Item <span className="text-rose-600">*</span>
            </label>
            <select
              id="kit-add-item"
              required
              value={addItemId}
              onChange={(e) => setAddItemId(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">Select item...</option>
              {inventoryItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name} ({it.available_quantity} avail)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="kit-add-qty" className="block text-sm font-medium text-slate-700">
              Quantity to Allocate <span className="text-rose-600">*</span>
            </label>
            <input
              id="kit-add-qty"
              type="number"
              min={1}
              required
              value={addQty}
              onChange={(e) => setAddQty(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutating || !addItemId}
              className="px-4 py-2 text-sm font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
            >
              {mutating ? 'Adding...' : 'Add to Kit'}
            </button>
          </div>
        </form>
      </Modal>

      <QRCodeModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        title={kit.name}
        subtitle={kit.template_name}
        code={kit.kit_code}
        qrValue={kit.qr_code}
      />
    </div>
  )
}
