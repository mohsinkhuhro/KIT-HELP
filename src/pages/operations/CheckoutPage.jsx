import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, Search, AlertCircle, CheckCircle2 } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { LoadingSpinner } from '../../components/common/EmptyState'
import { StatusBadge } from '../../components/common/StatusBadge'

export function CheckoutPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { isOnline } = useNetwork()
  const toast = useToast()

  const requestIdParam = searchParams.get('requestId')
  const projectIdParam = searchParams.get('projectId')

  const [loading, setLoading] = useState(true)
  const [kits, setKits] = useState([])
  const [items, setItems] = useState([])
  const [projects, setProjects] = useState([])
  const [users, setUsers] = useState([])

  const [resourceType, setResourceType] = useState('kit') // kit | item | unit
  const [resourceSearch, setResourceSearch] = useState('')
  const [selectedKitId, setSelectedKitId] = useState('')
  const [selectedItemId, setSelectedItemId] = useState('')
  const [selectedItemUnits, setSelectedItemUnits] = useState([])
  const [selectedUnitId, setSelectedUnitId] = useState('')
  const [projectId, setProjectId] = useState(projectIdParam || '')
  const [receivingUserId, setReceivingUserId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [expectedReturnDate, setExpectedReturnDate] = useState('')
  const [notes, setNotes] = useState('')
  const [linkedRequest, setLinkedRequest] = useState(null)

  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const load = async () => {
      try {
        const [kRes, iRes, pRes, uRes] = await Promise.all([
          apiRequest('/api/kits'),
          apiRequest('/api/inventory?limit=500'),
          apiRequest('/api/projects?status=Active'),
          apiRequest('/api/users/directory'),
        ])
        setKits(kRes.data || [])
        setItems(iRes.data?.items || [])
        setProjects(pRes.data || [])
        setUsers(uRes.data || [])

        if (requestIdParam) {
          const rRes = await apiRequest(`/api/requests/${requestIdParam}`)
          const reqData = rRes.data
          setLinkedRequest(reqData)
          setReceivingUserId(String(reqData.requester_id))
          if (reqData.project_id) setProjectId(String(reqData.project_id))
          if (reqData.needed_until) setExpectedReturnDate(reqData.needed_until)

          if (reqData.resource_type === 'kit') {
            setResourceType('kit')
            setSelectedKitId(String(reqData.kit_id))
          } else {
            const targetItem = (iRes.data?.items || []).find((i) => i.id === reqData.item_id)
            if (targetItem?.track_individually) {
              setResourceType('unit')
              setSelectedItemId(String(reqData.item_id))
            } else {
              setResourceType('item')
              setSelectedItemId(String(reqData.item_id))
              setQuantity(reqData.quantity || 1)
            }
          }
        }
      } catch (err) {
        setError(err.message || 'Failed to load check-out form data.')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [requestIdParam])

  useEffect(() => {
    if (resourceType !== 'unit' || !selectedItemId) {
      setSelectedItemUnits([])
      return
    }
    apiRequest(`/api/inventory/${selectedItemId}`)
      .then((res) => {
        const free = (res.data?.units || []).filter((u) => u.status === 'In Stock' && !u.kit_id)
        setSelectedItemUnits(free)
        if (free[0]) setSelectedUnitId(String(free[0].id))
      })
      .catch(() => setSelectedItemUnits([]))
  }, [resourceType, selectedItemId])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting || !isOnline) return
    setError('')
    setSubmitting(true)

    try {
      const body = {
        resource_type: resourceType,
        project_id: Number(projectId),
        receiving_user_id: Number(receivingUserId),
        expected_return_date: expectedReturnDate || null,
        notes: notes.trim(),
        ...(linkedRequest ? { request_id: linkedRequest.id } : {}),
      }

      if (resourceType === 'kit') {
        body.kit_id = Number(selectedKitId)
      } else if (resourceType === 'item') {
        body.item_id = Number(selectedItemId)
        body.quantity = Number(quantity)
      } else {
        body.unit_id = Number(selectedUnitId)
      }

      const res = await apiRequest('/api/transactions/checkout', { method: 'POST', body })
      toast.success(`Check-out confirmed (${res.data.transaction_ref}).`)
      navigate(`/projects/${projectId}`)
    } catch (err) {
      setError(err.message || 'Check-out failed.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <LoadingSpinner label="Preparing check-out desk..." />

  const q = resourceSearch.trim().toLowerCase()
  const filteredKits = kits.filter(
    (k) =>
      k.status !== 'Retired' &&
      k.status !== 'In Project' &&
      (!q || k.name.toLowerCase().includes(q) || k.kit_code.toLowerCase().includes(q))
  )
  const filteredBulkItems = items.filter(
    (i) =>
      !i.track_individually &&
      i.status !== 'Retired' &&
      (!q || i.name.toLowerCase().includes(q) || i.item_code.toLowerCase().includes(q))
  )
  const filteredTrackedItems = items.filter(
    (i) =>
      i.track_individually &&
      i.status !== 'Retired' &&
      (!q || i.name.toLowerCase().includes(q) || i.item_code.toLowerCase().includes(q))
  )

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Check-Out Equipment</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Choose equipment, a project and a recipient.
        </p>
      </div>

      {linkedRequest && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-950 flex items-start gap-2.5">
          <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              Fulfilling Approved Request {linkedRequest.request_code}
            </p>
            <p className="text-xs text-teal-800 mt-0.5">
              Requested by {linkedRequest.requester_name} · Needed from {linkedRequest.needed_from}
              {linkedRequest.proposed_project_title && !linkedRequest.project_id
                ? ` · Proposed project: "${linkedRequest.proposed_project_title}"`
                : ''}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
        {/* Resource Type Tabs */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            1. Resource Type
          </label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'kit', label: 'Physical Kit' },
              { id: 'item', label: 'Bulk Item' },
              { id: 'unit', label: 'Tracked Unit' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={resourceType === tab.id}
                onClick={() => setResourceType(tab.id)}
                className={`py-2 px-1 sm:px-3 rounded-lg border text-xs sm:text-sm font-semibold transition-colors ${
                  resourceType === tab.id
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search & Select Resource */}
        <div className="space-y-3">
          <label htmlFor="checkout-search" className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
            2. Select Resource
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="checkout-search"
              type="search"
              value={resourceSearch}
              onChange={(e) => setResourceSearch(e.target.value)}
              placeholder="Filter kits or items by name or code..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          {resourceType === 'kit' && (
            <select
              required
              value={selectedKitId}
              onChange={(e) => setSelectedKitId(e.target.value)}
              aria-label="Select physical kit"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">Select available kit...</option>
              {filteredKits.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.kit_code} — {k.name} [{k.status} / {k.completeness}]
                </option>
              ))}
            </select>
          )}

          {resourceType === 'item' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <select
                  required
                  value={selectedItemId}
                  onChange={(e) => setSelectedItemId(e.target.value)}
                  aria-label="Select inventory item"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Select bulk item...</option>
                  {filteredBulkItems.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.item_code} — {i.name} ({i.available_quantity} {i.unit_of_measure} available)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <input
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  aria-label="Check-out quantity"
                  placeholder="Qty"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
          )}

          {resourceType === 'unit' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                required
                value={selectedItemId}
                onChange={(e) => setSelectedItemId(e.target.value)}
                aria-label="Select tracked item type"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Select tracked item...</option>
                {filteredTrackedItems.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.available_quantity} free unit(s))
                  </option>
                ))}
              </select>

              <select
                required
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                aria-label="Select physical unit"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white font-mono"
              >
                <option value="">Select physical unit...</option>
                {selectedItemUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.unit_code} ({u.serial_number})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Assignment Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
          <div>
            <label htmlFor="co-project" className="block text-sm font-medium text-slate-700">
              Active Project <span className="text-rose-600">*</span>
            </label>
            <select
              id="co-project"
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">Select active project...</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.project_code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="co-receiver" className="block text-sm font-medium text-slate-700">
              Receiving Person <span className="text-rose-600">*</span>
            </label>
            <select
              id="co-receiver"
              required
              value={receivingUserId}
              onChange={(e) => setReceivingUserId(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">Select Learn O Bots user...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="co-return-date" className="block text-sm font-medium text-slate-700">
              Expected Return Date (optional)
            </label>
            <input
              id="co-return-date"
              type="date"
              value={expectedReturnDate}
              onChange={(e) => setExpectedReturnDate(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="co-notes" className="block text-sm font-medium text-slate-700">
              Notes
            </label>
            <input
              id="co-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional handover notes"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-slate-200">
          <div className="text-xs text-slate-500">
            <StatusBadge value="Staff Verified" />
          </div>
          <button
            type="submit"
            disabled={submitting || !isOnline}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
          >
            <ArrowUpRight className="w-4 h-4" />
            {submitting ? 'Recording Check-Out...' : 'Confirm Check-Out'}
          </button>
        </div>
      </form>
    </div>
  )
}
