import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search, Boxes, QrCode, AlertCircle } from 'lucide-react'
import { useCachedQuery } from '../../hooks/useCachedQuery'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { hasStaffAccess } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { EmptyState, ErrorState, LoadingSpinner } from '../../components/common/EmptyState'
import { QRCodeModal } from '../../components/common/QRCodeModal'

export function KitListPage() {
  const { user } = useAuth()
  const { isOnline } = useNetwork()
  const staff = hasStaffAccess(user)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [completenessFilter, setCompletenessFilter] = useState('')
  const [qrKit, setQrKit] = useState(null)

  const { data: kits, loading, error, refetch } = useCachedQuery('/api/kits', 'kits')

  if (loading && !kits) return <LoadingSpinner label="Loading physical kits..." />
  if (error && !kits) return <ErrorState message={error} onRetry={refetch} />

  const filtered = (kits || []).filter((k) => {
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      const match =
        k.name.toLowerCase().includes(q) ||
        k.kit_code.toLowerCase().includes(q) ||
        k.template_name.toLowerCase().includes(q) ||
        (k.location || '').toLowerCase().includes(q)
      if (!match) return false
    }
    if (statusFilter && k.status !== statusFilter) return false
    if (completenessFilter && k.completeness !== completenessFilter) return false
    return true
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Physical Kits</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {filtered.length} kits · {filtered.filter(k => k.completeness === 'Complete').length} complete
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/kit-templates"
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
          >
            Templates
          </Link>
          {staff && (
            <Link
              to="/kits/new"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 ${
                !isOnline ? 'pointer-events-none opacity-50' : ''
              }`}
            >
              <Plus className="w-4 h-4" />
              Create Kit
            </Link>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-3 gap-3">
        <div className="relative min-[400px]:col-span-2 md:col-span-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search kits" placeholder="Search kit name, ID or template"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by kit status"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        >
          <option value="">All Statuses</option>
          <option value="In Stock">In Stock</option>
          <option value="In Project">In Project</option>
          <option value="Incomplete">Incomplete</option>
          <option value="Under Repair">Under Repair</option>
        </select>

        <select
          value={completenessFilter}
          onChange={(e) => setCompletenessFilter(e.target.value)}
          aria-label="Filter by completeness"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        >
          <option value="">All kits</option>
          <option value="Complete">Complete</option>
          <option value="Missing Parts">Missing Parts</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No kits match your filter"
          description="Adjust your search filters or create a physical kit from a template."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((kit) => (
            <div key={kit.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 break-words">
                    <Link to={`/kits/${kit.id}`} className="text-base font-semibold text-slate-900 hover:text-teal-700 block">
                      {kit.name}
                    </Link>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      {kit.kit_code} · {kit.template_name}
                    </p>
                  </div>
                  <StatusBadge value={kit.status} />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <StatusBadge value={kit.completeness} />
                  {kit.location && (
                    <span className="text-xs text-slate-500">{kit.location}</span>
                  )}
                </div>

                {kit.completeness === 'Missing Parts' && (
                  <div className="mt-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      Missing {kit.missing_parts_count} component type(s):{' '}
                      {kit.missing_parts.map((m) => `${m.name} (-${m.missing_quantity})`).join(', ')}
                    </span>
                  </div>
                )}

                {kit.current_assignment && (
                  <div className="mt-3 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    Assigned to{' '}
                    <Link to={`/projects/${kit.current_assignment.project_id}`} className="font-medium text-teal-700 hover:underline">
                      {kit.current_assignment.project_title}
                    </Link>
                    <p className="text-slate-500 mt-0.5">Holder: {kit.current_assignment.responsible_user_name}</p>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <Link to={`/kits/${kit.id}`} className="text-xs font-semibold text-teal-700 hover:text-teal-800">
                  View Kit Details →
                </Link>
                <button
                  type="button"
                  onClick={() => setQrKit(kit)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  QR Label
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {qrKit && (
        <QRCodeModal
          open={Boolean(qrKit)}
          onClose={() => setQrKit(null)}
          title={qrKit.name}
          subtitle={qrKit.template_name}
          code={qrKit.kit_code}
          qrValue={qrKit.qr_code}
        />
      )}
    </div>
  )
}
