import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, ClipboardList, AlertCircle } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { formatDate, hasStaffAccess } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { EmptyState, ErrorState, LoadingSpinner } from '../../components/common/EmptyState'
import { Modal } from '../../components/common/Modal'

export function RequestsListPage() {
  const { user } = useAuth()
  const { isOnline, reconnectCount } = useNetwork()
  const toast = useToast()
  const staff = hasStaffAccess(user)

  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')

  // New Request Modal
  const [newOpen, setNewOpen] = useState(false)
  const [kits, setKits] = useState([])
  const [items, setItems] = useState([])
  const [projects, setProjects] = useState([])
  const [resourceType, setResourceType] = useState('kit')
  const [kitId, setKitId] = useState('')
  const [itemId, setItemId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [projectMode, setProjectMode] = useState('existing') // existing | proposed
  const [projectId, setProjectId] = useState('')
  const [proposedTitle, setProposedTitle] = useState('')
  const [neededFrom, setNeededFrom] = useState(() => new Date().toISOString().slice(0, 10))
  const [neededUntil, setNeededUntil] = useState('')
  const [purpose, setPurpose] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')

  const loadRequests = async () => {
    setLoading(true)
    setError('')
    try {
      const qs = statusFilter !== 'All' ? `?status=${statusFilter}` : ''
      const res = await apiRequest(`/api/requests${qs}`)
      setRequests(res.data || [])
    } catch (err) {
      setError(err.message || 'Failed to load requests.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadRequests()
  }, [statusFilter, reconnectCount])

  const openNewRequest = async () => {
    setFormError('')
    setNewOpen(true)
    try {
      const [kRes, iRes, pRes] = await Promise.all([
        apiRequest('/api/kits'),
        apiRequest('/api/inventory?limit=500'),
        apiRequest('/api/projects?status=Active'),
      ])
      setKits((kRes.data || []).filter((k) => k.status !== 'Retired'))
      setItems((iRes.data?.items || []).filter((i) => i.status !== 'Retired'))
      setProjects(pRes.data || [])
      if (pRes.data?.[0]) setProjectId(String(pRes.data[0].id))
    } catch (err) {
      setFormError(err.message)
    }
  }

  const handleCreate = async (e) => {
    e.preventDefault()
    if (submitting || !isOnline) return
    setFormError('')
    setSubmitting(true)
    try {
      const body = {
        resource_type: resourceType,
        quantity: resourceType === 'kit' ? 1 : Number(quantity),
        needed_from: neededFrom,
        needed_until: neededUntil || null,
        purpose: purpose.trim(),
        ...(resourceType === 'kit' ? { kit_id: Number(kitId) } : { item_id: Number(itemId) }),
        ...(projectMode === 'existing'
          ? { project_id: Number(projectId) }
          : { proposed_project_title: proposedTitle.trim() }),
      }
      const res = await apiRequest('/api/requests', { method: 'POST', body })
      toast.success(`Request ${res.data.request_code} submitted for approval.`)
      setNewOpen(false)
      setPurpose('')
      loadRequests()
    } catch (err) {
      setFormError(err.message || 'Failed to submit request.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {staff ? 'Equipment requests' : 'My requests'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {staff
              ? 'Review requests and manage check-outs.'
              : 'Submit requests for robotics kits or items and track approval status.'}
          </p>
        </div>

        <button
          type="button"
          onClick={openNewRequest}
          disabled={!isOnline}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 self-start"
        >
          <Plus className="w-4 h-4" />
          New Request
        </button>
      </div>

      {/* Status Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap gap-1.5">
        {['All', 'Pending', 'Approved', 'Fulfilled', 'Declined', 'Cancelled'].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              statusFilter === tab
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingSpinner label="Loading requests..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadRequests} />
      ) : requests.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No requests found"
          description="Submit a new kit or item request to get started."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100">
            {requests.map(r => (
              <Link key={r.id} to={`/requests/${r.id}`} className="block p-4 space-y-2 text-xs text-slate-600">
                <div className="flex items-center justify-between">
                  <span>{r.request_code}</span><StatusBadge value={r.status} />
                </div>
                <h2 className="font-bold text-sm text-slate-900">{r.kit_name || r.item_name} × {r.quantity}</h2>
                <p>{staff && r.requester_name + ' · '}{r.project_title || r.proposed_project_title}</p>
                <p>Needed {formatDate(r.needed_from)} · {r.available_quantity ?? '—'} available</p>
              </Link>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-3 px-4">Request</th>
                  <th className="py-3 px-4">Resource</th>
                  <th className="py-3 px-4 hidden md:table-cell">Project</th>
                  {staff && <th className="py-3 px-4">Requester</th>}
                  <th className="py-3 px-4 hidden sm:table-cell">Needed</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800">{r.request_code}</td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{r.kit_name || r.item_name}</p>
                      <p className="text-xs text-slate-500">
                        Qty: {r.quantity} · Current avail: {r.available_quantity ?? '—'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-600 hidden md:table-cell">
                      {r.project_title || r.proposed_project_title}
                    </td>
                    {staff && <td className="py-3 px-4 text-slate-700">{r.requester_name}</td>}
                    <td className="py-3 px-4 text-slate-500 text-xs hidden sm:table-cell">
                      {formatDate(r.needed_from)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={r.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link to={`/requests/${r.id}`} className="text-xs font-semibold text-teal-700 hover:underline">
                        Open →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Submit Request Modal */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="Submit Equipment Request"
        subtitle="Requests do not reserve or modify stock until fulfilled by Staff."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setResourceType('kit')}
              className={`py-2 rounded-lg border text-sm font-medium ${
                resourceType === 'kit' ? 'bg-teal-50 border-teal-600 text-teal-900' : 'border-slate-200 text-slate-600'
              }`}
            >
              Request Kit
            </button>
            <button
              type="button"
              onClick={() => setResourceType('item')}
              className={`py-2 rounded-lg border text-sm font-medium ${
                resourceType === 'item' ? 'bg-teal-50 border-teal-600 text-teal-900' : 'border-slate-200 text-slate-600'
              }`}
            >
              Request Item
            </button>
          </div>

          {resourceType === 'kit' ? (
            <div>
              <label htmlFor="req-kit" className="block text-sm font-medium text-slate-700">
                Kit <span className="text-rose-600">*</span>
              </label>
              <select
                id="req-kit"
                required
                value={kitId}
                onChange={(e) => setKitId(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Select kit...</option>
                {kits.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name} ({k.kit_code}) — {k.status}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label htmlFor="req-item" className="block text-sm font-medium text-slate-700">
                  Item <span className="text-rose-600">*</span>
                </label>
                <select
                  id="req-item"
                  required
                  value={itemId}
                  onChange={(e) => setItemId(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Select item...</option>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.available_quantity} avail)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="req-qty" className="block text-sm font-medium text-slate-700">
                  Qty <span className="text-rose-600">*</span>
                </label>
                <input
                  id="req-qty"
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">
              Project <span className="text-rose-600">*</span>
            </label>
            <div className="flex gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={projectMode === 'existing'}
                  onChange={() => setProjectMode('existing')}
                />
                Existing Active Project
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={projectMode === 'proposed'}
                  onChange={() => setProjectMode('proposed')}
                />
                Proposed Project
              </label>
            </div>
            {projectMode === 'existing' ? (
              <select
                required
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                aria-label="Select existing project"
                className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Select project...</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.project_code})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                required
                value={proposedTitle}
                onChange={(e) => setProposedTitle(e.target.value)}
                placeholder="Enter proposed project title"
                className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="req-from" className="block text-xs font-medium text-slate-700">
                Needed From <span className="text-rose-600">*</span>
              </label>
              <input
                id="req-from"
                type="date"
                required
                value={neededFrom}
                onChange={(e) => setNeededFrom(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="req-until" className="block text-xs font-medium text-slate-700">
                Needed Until
              </label>
              <input
                id="req-until"
                type="date"
                value={neededUntil}
                onChange={(e) => setNeededUntil(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="req-purpose" className="block text-sm font-medium text-slate-700">
              Purpose / Notes
            </label>
            <textarea
              id="req-purpose"
              rows={2}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setNewOpen(false)}
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !isOnline}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
