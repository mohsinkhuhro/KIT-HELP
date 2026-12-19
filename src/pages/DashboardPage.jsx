import React from 'react'
import { Link } from 'react-router-dom'
import {
  Package,
  CheckCircle2,
  FolderKanban,
  AlertTriangle,
  Clock,
  Wrench,
  Boxes,
  ClipboardList,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react'
import { useCachedQuery } from '../hooks/useCachedQuery'
import { useAuth } from '../context/AuthContext'
import { useNetwork } from '../context/NetworkContext'
import { formatDateTime, hasStaffAccess } from '../utils/formatters'
import { StatusBadge } from '../components/common/StatusBadge'
import { ErrorState, LoadingSpinner } from '../components/common/EmptyState'

export function DashboardPage() {
  const { user } = useAuth()
  const { isOnline } = useNetwork()
  const staff = hasStaffAccess(user)
  const { data, loading, error, refetch } = useCachedQuery('/api/dashboard', 'dashboard')

  if (loading && !data) return <LoadingSpinner label="Loading operational dashboard..." />
  if (error && !data) return <ErrorState message={error} onRetry={refetch} />

  const summary = data?.summary || {}
  const lowStock = data?.low_stock_items || []
  const overdue = data?.overdue_assignments || []
  const activeProjects = data?.active_projects || []
  const pendingRequests = data?.pending_requests || []
  const recentActivities = data?.recent_activities || []
  const categories = data?.category_breakdown || []

  const kpis = [
    {
      label: 'Total Units On-Hand',
      value: summary.total_on_hand ?? 0,
      sub: `${summary.total_item_types ?? 0} item types`,
      icon: Package,
      tone: 'text-slate-700 bg-slate-100',
    },
    {
      label: 'Available Stock',
      value: summary.total_available ?? 0,
      sub: `${summary.total_allocated ?? 0} allocated`,
      icon: CheckCircle2,
      tone: 'text-emerald-700 bg-emerald-50',
    },
    {
      label: 'In Projects / Checked Out',
      value: summary.in_projects_assignments ?? 0,
      sub: `${summary.checked_out_items ?? 0} standalone items`,
      icon: FolderKanban,
      tone: 'text-indigo-700 bg-indigo-50',
    },
    {
      label: 'Under Repair',
      value: summary.total_under_repair ?? 0,
      sub: `${summary.kits_under_repair ?? 0} kits in repair`,
      icon: Wrench,
      tone: 'text-orange-700 bg-orange-50',
    },
    {
      label: 'Low-Stock Alerts',
      value: summary.low_stock_count ?? 0,
      sub: 'At or below threshold',
      icon: AlertTriangle,
      tone: (summary.low_stock_count ?? 0) > 0 ? 'text-rose-700 bg-rose-50' : 'text-slate-600 bg-slate-100',
    },
    {
      label: 'Overdue Returns',
      value: summary.overdue_count ?? 0,
      sub: `${summary.active_projects_count ?? 0} active projects`,
      icon: Clock,
      tone: (summary.overdue_count ?? 0) > 0 ? 'text-rose-700 bg-rose-50' : 'text-slate-600 bg-slate-100',
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Operations Dashboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time stock availability, physical kits, project allocations, and store activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {staff ? (
            <>
              <Link
                to="/operations/checkout"
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 ${
                  !isOnline ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <ArrowUpRight className="w-4 h-4" />
                Check-Out
              </Link>
              <Link
                to="/operations/checkin"
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 ${
                  !isOnline ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <ArrowDownLeft className="w-4 h-4" />
                Check-In
              </Link>
            </>
          ) : (
            <Link
              to="/requests"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800"
            >
              <ClipboardList className="w-4 h-4" />
              Request Equipment
            </Link>
          )}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon
          return (
            <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4 flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{kpi.value}</p>
                <p className="text-xs text-slate-500 mt-1">{kpi.sub}</p>
              </div>
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${kpi.tone}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          )
        })}
      </div>

      {/* Kit Status Strip + Category Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Boxes className="w-4 h-4 text-teal-700" />
              Physical Kit Readiness
            </h2>
            <Link to="/kits" className="text-xs font-medium text-teal-700 hover:text-teal-800">
              View all kits
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-xs text-slate-500">Total Kits</p>
              <p className="text-lg font-bold text-slate-900 tabular-nums">{summary.total_kits ?? 0}</p>
            </div>
            <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200">
              <p className="text-xs text-emerald-800">In Stock</p>
              <p className="text-lg font-bold text-emerald-900 tabular-nums">{summary.kits_in_stock ?? 0}</p>
            </div>
            <div className="p-3 rounded-lg bg-indigo-50/60 border border-indigo-200">
              <p className="text-xs text-indigo-800">In Project</p>
              <p className="text-lg font-bold text-indigo-900 tabular-nums">{summary.kits_in_project ?? 0}</p>
            </div>
            <div className="p-3 rounded-lg bg-amber-50/60 border border-amber-200">
              <p className="text-xs text-amber-800">Missing Parts</p>
              <p className="text-lg font-bold text-amber-900 tabular-nums">{summary.kits_incomplete ?? 0}</p>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Stock by Category</h2>
            <Link to="/inventory" className="text-xs font-medium text-teal-700 hover:text-teal-800">
              Open inventory
            </Link>
          </div>
          {categories.length === 0 ? (
            <p className="text-sm text-slate-500">No inventory categories recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {categories.slice(0, 5).map((cat) => {
                const availPct = cat.on_hand > 0 ? Math.round((cat.available / cat.on_hand) * 100) : 0
                return (
                  <div key={cat.category}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700">{cat.category}</span>
                      <span className="text-slate-500 tabular-nums">
                        {cat.available} avail / {cat.on_hand} on-hand
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-teal-600 rounded-full" style={{ width: `${availPct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Low Stock + Overdue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Low-Stock Items</h2>
            <Link to="/inventory?lowStock=true" className="text-xs font-medium text-teal-700 hover:text-teal-800">
              View all
            </Link>
          </div>
          {lowStock.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">All active items are above their low-stock thresholds.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {lowStock.map((item) => (
                <li key={item.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50">
                  <div className="min-w-0">
                    <Link to={`/inventory/${item.id}`} className="text-sm font-medium text-slate-900 hover:text-teal-700 truncate block">
                      {item.name}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {item.item_code} · Threshold: {item.low_stock_threshold} {item.unit_of_measure}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold tabular-nums">
                      {item.available_quantity} avail
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Overdue Resources</h2>
            {staff && (
              <Link to="/operations/checkin" className="text-xs font-medium text-teal-700 hover:text-teal-800">
                Process check-in
              </Link>
            )}
          </div>
          {overdue.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No resources are currently overdue.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {overdue.map((a) => (
                <li key={a.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {a.kit_name || a.item_name} {a.unit_code ? `(${a.unit_code})` : ''}
                    </p>
                    <p className="text-xs text-slate-500">
                      {a.project_title} · Holder: {a.responsible_user_name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusBadge value="Overdue" />
                    <p className="text-[11px] text-rose-700 mt-1">Due {a.expected_return_date}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Pending Requests + Active Projects + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {staff ? 'Pending Requests Queue' : 'Your Active Requests'}
            </h2>
            <Link to="/requests" className="text-xs font-medium text-teal-700 hover:text-teal-800">
              Manage
            </Link>
          </div>
          {pendingRequests.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No pending requests right now.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {pendingRequests.map((r) => (
                <li key={r.id} className="px-5 py-3 flex items-center justify-between gap-2 hover:bg-slate-50">
                  <div className="min-w-0">
                    <Link to={`/requests/${r.id}`} className="text-sm font-medium text-slate-900 hover:text-teal-700 truncate block">
                      {r.kit_name || r.item_name} (×{r.quantity})
                    </Link>
                    <p className="text-xs text-slate-500 truncate">
                      {r.requester_name} · {r.project_title || r.proposed_project_title}
                    </p>
                  </div>
                  <StatusBadge value={r.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Active Projects</h2>
            <Link to="/projects" className="text-xs font-medium text-teal-700 hover:text-teal-800">
              All projects
            </Link>
          </div>
          {activeProjects.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No active projects.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {activeProjects.map((p) => (
                <li key={p.id} className="px-5 py-3 flex items-center justify-between gap-2 hover:bg-slate-50">
                  <div className="min-w-0">
                    <Link to={`/projects/${p.id}`} className="text-sm font-medium text-slate-900 hover:text-teal-700 truncate block">
                      {p.title}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {p.project_code} · {p.member_count} member(s) · {p.active_assignment_count} assigned
                    </p>
                  </div>
                  <StatusBadge value={p.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Store Activity</h2>
          </div>
          {recentActivities.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No transactions recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentActivities.slice(0, 6).map((t) => (
                <li key={t.id} className="px-5 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 uppercase tracking-wide">
                      {t.type.replace('_', ' ')}
                    </span>
                    <span className="text-slate-400">{formatDateTime(t.created_at)}</span>
                  </div>
                  <p className="text-slate-600 mt-0.5 truncate">
                    {t.kit_name || t.item_name} {t.unit_code ? `(${t.unit_code})` : ''} · Qty {t.quantity}
                  </p>
                  <p className="text-slate-500 truncate">
                    By {t.staff_user_name} {t.project_title ? `· ${t.project_title}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
