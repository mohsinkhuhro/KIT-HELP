import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowDownLeft, Search, AlertCircle } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { formatDate } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { EmptyState, LoadingSpinner } from '../../components/common/EmptyState'
import { Modal } from '../../components/common/Modal'

export function CheckinPage() {
  const [searchParams] = useSearchParams()
  const { isOnline, reconnectCount } = useNetwork()
  const toast = useToast()
  const preselectedId = searchParams.get('assignmentId')

  const [assignments, setAssignments] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedAssign, setSelectedAssign] = useState(null)

  const [conditionStatus, setConditionStatus] = useState('Good')
  const [returnedQty, setReturnedQty] = useState(1)
  const [damagedQty, setDamagedQty] = useState(0)
  const [lostQty, setLostQty] = useState(0)
  const [notes, setNotes] = useState('')
  const [kitDetails, setKitDetails] = useState(null)
  const [missingParts, setMissingParts] = useState({})
  const [damagedParts, setDamagedParts] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [modalError, setModalError] = useState('')

  const loadAssignments = async () => {
    setLoading(true)
    try {
      const res = await apiRequest('/api/transactions/assignments?status=All')
      const openOnes = (res.data || []).filter((a) => a.status === 'Active' || a.status === 'Retained')
      setAssignments(openOnes)

      if (preselectedId) {
        const found = openOnes.find((a) => String(a.id) === preselectedId)
        if (found) openCheckinModal(found)
      }
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAssignments()
  }, [reconnectCount])

  const openCheckinModal = async (assign) => {
    setSelectedAssign(assign)
    setConditionStatus('Good')
    setReturnedQty(assign.quantity_outstanding)
    setDamagedQty(0)
    setLostQty(0)
    setNotes('')
    setMissingParts({})
    setDamagedParts({})
    setModalError('')
    setKitDetails(null)

    if (assign.resource_type === 'kit' && assign.kit_id) {
      try {
        const res = await apiRequest(`/api/kits/${assign.kit_id}`)
        setKitDetails(res.data)
      } catch {
        setKitDetails(null)
      }
    }
  }

  const handleConfirmCheckin = async (e) => {
    e.preventDefault()
    if (!selectedAssign || submitting || !isOnline) return
    setModalError('')
    setSubmitting(true)

    try {
      const missingArr = Object.entries(missingParts)
        .filter(([, q]) => Number(q) > 0)
        .map(([item_id, quantity]) => ({ item_id: Number(item_id), quantity: Number(quantity) }))

      const damagedArr = Object.entries(damagedParts)
        .filter(([, q]) => Number(q) > 0)
        .map(([item_id, quantity]) => ({ item_id: Number(item_id), quantity: Number(quantity) }))

      const body = {
        assignment_id: selectedAssign.id,
        condition_status: conditionStatus,
        notes: notes.trim(),
        missing_parts: missingArr,
        damaged_parts: damagedArr,
      }

      if (selectedAssign.resource_type === 'item') {
        body.returned_quantity = Number(returnedQty)
        body.damaged_quantity = Number(damagedQty)
        body.lost_quantity = Number(lostQty)
      }

      const res = await apiRequest('/api/transactions/checkin', { method: 'POST', body })
      toast.success(`Check-in recorded (${res.data.transaction_ref}).`)
      setSelectedAssign(null)
      loadAssignments()
    } catch (err) {
      setModalError(err.message || 'Check-in failed.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <LoadingSpinner label="Loading active assignments..." />

  const filtered = assignments.filter((a) => {
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    return (
      a.assignment_code.toLowerCase().includes(q) ||
      (a.project_title || '').toLowerCase().includes(q) ||
      (a.responsible_user_name || '').toLowerCase().includes(q) ||
      (a.item_name || '').toLowerCase().includes(q) ||
      (a.kit_name || '').toLowerCase().includes(q) ||
      (a.unit_code || '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Check-In Resources</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Inspect returned equipment and record any missing parts.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search check-outs" placeholder="Code, project, holder or item"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ArrowDownLeft}
          title={search.trim() ? 'No matching check-outs' : 'No active check-outs to return'}
          description={search.trim() ? 'Try another item or project.' : 'All assigned kits and items have been checked in.'}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100">
            {filtered.map(a => (
              <article key={a.id} className="p-4 text-sm space-y-2 break-words">
                <p className="font-mono text-xs text-slate-500">{a.assignment_code}</p>
                <h2 className="font-bold">{a.kit_name || a.item_name} {a.unit_code} × {a.quantity_outstanding}</h2>
                <p>{a.responsible_user_name} · {a.project_title}</p>
                <div className="flex items-center justify-between gap-2">
                  <span className={a.is_overdue ? 'text-rose-700' : 'text-slate-600'}>
                    {a.is_overdue ? 'Overdue' : 'Due'} {formatDate(a.expected_return_date)}
                  </span>
                  <button onClick={() => openCheckinModal(a)} disabled={!isOnline}
                    className="rounded-lg bg-teal-700 text-white px-4 shrink-0 disabled:opacity-50">Check-In</button>
                </div>
              </article>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-3 px-4">Resource</th>
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-4">Holder</th>
                  <th className="py-3 px-4 text-right">Outstanding</th>
                  <th className="py-3 px-4 hidden md:table-cell">Due Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((a) => (
                  <tr key={a.id} className={a.is_overdue ? 'bg-rose-50/40' : ''}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">
                        {a.kit_name || a.item_name} {a.unit_code ? `(${a.unit_code})` : ''}
                      </p>
                      <p className="text-xs font-mono text-slate-500">{a.assignment_code}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{a.project_title}</td>
                    <td className="py-3 px-4 text-slate-700">{a.responsible_user_name}</td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums">{a.quantity_outstanding}</td>
                    <td className="py-3 px-4 text-slate-500 hidden md:table-cell">{formatDate(a.expected_return_date)}</td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge value={a.status} />
                        {Boolean(a.is_overdue) && <StatusBadge value="Overdue" />}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openCheckinModal(a)}
                        disabled={!isOnline}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-50"
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                        Check-In
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Check-in Inspection Modal */}
      <Modal
        open={Boolean(selectedAssign)}
        onClose={() => setSelectedAssign(null)}
        title="Confirm Resource Check-In"
        subtitle={
          selectedAssign
            ? `${selectedAssign.kit_name || selectedAssign.item_name} · Outstanding: ${selectedAssign.quantity_outstanding}`
            : ''
        }
        maxWidth="max-w-xl"
      >
        {selectedAssign && (
          <form onSubmit={handleConfirmCheckin} className="space-y-4">
            {modalError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <div>
              <label htmlFor="ci-condition" className="block text-sm font-medium text-slate-700">
                Overall Condition
              </label>
              <select
                id="ci-condition"
                value={conditionStatus}
                onChange={(e) => setConditionStatus(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="Good">Good (All intact)</option>
                <option value="Missing Parts">Missing Parts</option>
                <option value="Damaged">Damaged / Needs Repair</option>
                <option value="Lost">Lost</option>
              </select>
            </div>

            {selectedAssign.resource_type === 'item' && (
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="ci-ret-qty" className="block text-xs font-medium text-slate-700">
                    Returned Good
                  </label>
                  <input
                    id="ci-ret-qty"
                    type="number"
                    min={0}
                    max={selectedAssign.quantity_outstanding}
                    value={returnedQty}
                    onChange={(e) => setReturnedQty(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="ci-dmg-qty" className="block text-xs font-medium text-slate-700">
                    Damaged (Repair)
                  </label>
                  <input
                    id="ci-dmg-qty"
                    type="number"
                    min={0}
                    max={selectedAssign.quantity_outstanding}
                    value={damagedQty}
                    onChange={(e) => setDamagedQty(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="ci-lost-qty" className="block text-xs font-medium text-slate-700">
                    Lost
                  </label>
                  <input
                    id="ci-lost-qty"
                    type="number"
                    min={0}
                    max={selectedAssign.quantity_outstanding}
                    value={lostQty}
                    onChange={(e) => setLostQty(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
            )}

            {selectedAssign.resource_type === 'kit' && kitDetails && conditionStatus !== 'Lost' && (
              <div className="border border-slate-200 rounded-lg p-3.5 space-y-2 bg-slate-50">
                <p className="text-xs font-semibold text-slate-700">
                  Report Any Missing or Damaged Kit Contents (optional)
                </p>
                {(kitDetails.checklist || [])
                  .filter((c) => c.actual_quantity > 0)
                  .map((c) => (
                    <div key={c.item_id} className="grid grid-cols-12 items-center gap-2 text-xs">
                      <span className="col-span-6 font-medium text-slate-800 truncate">
                        {c.name} (in kit: {c.actual_quantity})
                      </span>
                      <div className="col-span-3">
                        <input
                          type="number"
                          min={0}
                          max={c.actual_quantity}
                          placeholder="Missing"
                          value={missingParts[c.item_id] || ''}
                          onChange={(e) =>
                            setMissingParts((prev) => ({ ...prev, [c.item_id]: e.target.value }))
                          }
                          aria-label={`Missing quantity of ${c.name}`}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums"
                        />
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          min={0}
                          max={c.actual_quantity}
                          placeholder="Damaged"
                          value={damagedParts[c.item_id] || ''}
                          onChange={(e) =>
                            setDamagedParts((prev) => ({ ...prev, [c.item_id]: e.target.value }))
                          }
                          aria-label={`Damaged quantity of ${c.name}`}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums"
                        />
                      </div>
                    </div>
                  ))}
              </div>
            )}

            <div>
              <label htmlFor="ci-notes" className="block text-sm font-medium text-slate-700">
                Inspection Notes
              </label>
              <textarea
                id="ci-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Condition details, damage description, etc."
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedAssign(null)}
                className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !isOnline}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
              >
                {submitting ? 'Processing...' : 'Confirm Check-In'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
