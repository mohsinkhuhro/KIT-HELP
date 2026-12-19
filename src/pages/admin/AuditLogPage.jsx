import React, { useEffect, useState } from 'react'
import { Download, Lock, Search, ChevronLeft, ChevronRight, FileClock } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { formatDateTime } from '../../utils/formatters'
import { EmptyState, ErrorState, LoadingSpinner } from '../../components/common/EmptyState'

export function AuditLogPage() {
  const { isOnline, reconnectCount } = useNetwork()
  const toast = useToast()

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [search, setSearch] = useState('')
  const [actorId, setActorId] = useState('')
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)

  const loadAudit = async () => {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '25' })
      if (search.trim()) qs.set('search', search.trim())
      if (actorId) qs.set('actorId', actorId)
      if (action) qs.set('action', action)
      if (entityType) qs.set('entityType', entityType)
      if (dateFrom) qs.set('dateFrom', dateFrom)
      if (dateTo) qs.set('dateTo', dateTo)
      const res = await apiRequest(`/api/audit?${qs.toString()}`)
      setData(res.data)
    } catch (err) {
      setError(err.message || 'Failed to load audit log.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAudit()
  }, [page, actorId, action, entityType, dateFrom, dateTo, reconnectCount])

  const handleExport = async () => {
    if (!isOnline) {
      toast.error('Reconnect to export audit logs.')
      return
    }
    try {
      const qs = new URLSearchParams()
      if (search.trim()) qs.set('search', search.trim())
      if (actorId) qs.set('actorId', actorId)
      if (action) qs.set('action', action)
      if (entityType) qs.set('entityType', entityType)
      if (dateFrom) qs.set('dateFrom', dateFrom)
      if (dateTo) qs.set('dateTo', dateTo)
      const response = await apiRequest(`/api/audit/export?${qs.toString()}`, { rawResponse: true })
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'learnobots-audit-log.csv'
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Audit log CSV exported.')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const rows = data?.rows || []
  const total = data?.total || 0
  const totalPages = Math.max(1, Math.ceil(total / 25))

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Audit Log</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Tamper-resistant, read-only operational ledger retained for compliance and traceability.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={!isOnline}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 self-start"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-100/80 px-4 py-2.5 text-xs text-slate-700 flex items-center gap-2">
        <Lock className="w-3.5 h-3.5 text-slate-600 shrink-0" />
        <span>
          Audit entries are strictly read-only and enforced at the database level. No role—including Admin—can edit or delete log records.
        </span>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setPage(1)
            loadAudit()
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search actor, action, entity ID, or details..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium">
            Search
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <select
            value={actorId}
            onChange={(e) => {
              setActorId(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by user"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Users</option>
            {(data?.actors || []).map((a) => (
              <option key={a.actor_id} value={a.actor_id}>{a.actor_name}</option>
            ))}
          </select>

          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by operation"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Operations</option>
            {(data?.actions || []).map((act) => (
              <option key={act} value={act}>{act}</option>
            ))}
          </select>

          <select
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by entity"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Entities</option>
            {(data?.entity_types || []).map((et) => (
              <option key={et} value={et}>{et}</option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value)
              setPage(1)
            }}
            aria-label="From date"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value)
              setPage(1)
            }}
            aria-label="To date"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      {loading && !data ? (
        <LoadingSpinner label="Loading audit trail..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadAudit} />
      ) : rows.length === 0 ? (
        <EmptyState icon={FileClock} title="No audit entries found" description="Adjust your search or date filters." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 uppercase font-semibold">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Operation</th>
                  <th className="py-3 px-4">Entity</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4">Changes / Context</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 align-top">
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">{formatDateTime(r.created_at)}</td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-900">{r.actor_name}</span>
                      <span className="block text-[11px] text-slate-500">{r.actor_role}</span>
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">{r.action}</td>
                    <td className="py-3 px-4">
                      <span className="uppercase text-slate-500">{r.entity_type}</span>{' '}
                      <span className="font-mono font-semibold text-slate-900">{r.entity_id}</span>
                      {r.project_title && <span className="block text-slate-500">{r.project_title}</span>}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{r.quantity ?? '—'}</td>
                    <td className="py-3 px-4 max-w-md text-slate-600">
                      {r.previous_values && (
                        <div className="text-[11px] text-slate-500 truncate">
                          Prev: {JSON.stringify(r.previous_values)}
                        </div>
                      )}
                      {r.new_values && (
                        <div className="text-[11px] text-slate-800 truncate">
                          New: {JSON.stringify(r.new_values)}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page {page} of {totalPages} ({total} audit records)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
