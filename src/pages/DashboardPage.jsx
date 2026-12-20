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
  ChevronRight,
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

  const stats = [
    ['On hand', summary.total_on_hand, (summary.total_item_types ?? 0) + ' item types', Package, 'blue', '/inventory'],
    ['Available', summary.total_available, (summary.total_allocated ?? 0) + ' allocated', CheckCircle2, 'mint', '/inventory'],
    ['Assignments', summary.in_projects_assignments, (summary.checked_out_items ?? 0) + ' standalone items', FolderKanban, 'purple', '/projects'],
    ['Under repair', summary.total_under_repair, (summary.kits_under_repair ?? 0) + ' kits in repair', Wrench, 'apricot', '/inventory?status=Under%20Repair'],
  ]
  const date = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).format(new Date())

  return (
    <div className="dashboard space-y-5">
      <section className="welcome">
        <div>
          <p>{date}</p>
          <h1 aria-label="Operations Dashboard">Hi, {user.name.trim().split(/\s+/)[0]}!</h1>
          <div className="desk-actions">
            {staff ? (
              <>
                <Link to="/operations/checkout" aria-disabled={!isOnline} onClick={e => !isOnline && e.preventDefault()}>
                  <ArrowUpRight size={17} /> Check-Out
                </Link>
                <Link to="/operations/checkin" aria-disabled={!isOnline} onClick={e => !isOnline && e.preventDefault()}>
                  <ArrowDownLeft size={17} /> Check-In
                </Link>
              </>
            ) : (
              <Link to="/requests"><ClipboardList size={17} /> Request Equipment</Link>
            )}
          </div>
        </div>
        <img src="/lab-bot.svg" alt="" />
      </section>

      <section>
        <div className="section-title">
          <h2>Inventory overview</h2>
          <Link to="/inventory">View all <ChevronRight size={15} /></Link>
        </div>
        <div className="stat-grid">
          {stats.map(([label, value, note, Icon, color, to]) => (
            <Link key={label} to={to} className="stat">
              <span className={color}><Icon size={19} /></span>
              <h3>{label}</h3>
              <strong>{(value ?? 0).toLocaleString()}</strong>
              <p>{note}</p>
            </Link>
          ))}
        </div>
        <div className="alerts">
          <Link to="/inventory?lowStock=true" className={summary.low_stock_count ? 'low' : 'clear'}><AlertTriangle size={17} /><b>{summary.low_stock_count ?? 0}</b> low stock<ChevronRight size={15} /></Link>
          <a href="#overdue" className={summary.overdue_count ? 'late' : 'clear'}><Clock size={17} /><b>{summary.overdue_count ?? 0}</b> overdue<ChevronRight size={15} /></a>
        </div>
      </section>

      {/* Kit Status Strip + Category Distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Boxes className="w-4 h-4 text-teal-700" />
              Kit readiness
            </h2>
            <Link to="/kits" className="text-xs font-medium text-teal-700 hover:text-teal-800">
              All kits →
            </Link>
          </div>
          <div className="kit-stats">
            <div><b>{summary.total_kits ?? 0}</b>Total kits</div>
            <div><b>{summary.kits_in_stock ?? 0}</b>In stock</div>
            <div><b>{summary.kits_in_project ?? 0}</b>In project</div>
            <div><b>{summary.kits_incomplete ?? 0}</b>Incomplete</div>
          </div>
          <Link to="/projects" className="project-line">
            <FolderKanban size={17} /> Active projects
            <strong>{summary.active_projects_count ?? 0}</strong><ChevronRight size={15} />
          </Link>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Stock by category</h2>
            <Link to="/inventory" className="text-xs font-medium text-teal-700 hover:text-teal-800">
              Inventory →
            </Link>
          </div>
          {categories.length === 0 ? (
            <p className="text-sm text-slate-500">No inventory categories recorded yet.</p>
          ) : (
            <div className="bars space-y-3">
              {categories.slice(0, 5).map((cat) => {
                const availPct = cat.on_hand > 0 ? Math.round((cat.available / cat.on_hand) * 100) : 0
                return (
                  <div key={cat.category}>
                    <div className="flex items-center justify-between gap-2 text-xs mb-1">
                      <span className="font-medium text-slate-700">{cat.category}</span>
                      <span className="text-slate-500 tabular-nums shrink-0">
                        {cat.available} / {cat.on_hand} available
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
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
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

        <section id="overdue" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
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
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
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
