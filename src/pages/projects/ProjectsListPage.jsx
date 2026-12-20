import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search, FolderKanban, Users, PackageCheck, AlertTriangle } from 'lucide-react'
import { useCachedQuery } from '../../hooks/useCachedQuery'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { formatDate, hasStaffAccess } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { EmptyState, ErrorState, LoadingSpinner } from '../../components/common/EmptyState'

export function ProjectsListPage() {
  const { user } = useAuth()
  const { isOnline } = useNetwork()
  const staff = hasStaffAccess(user)

  const [statusFilter, setStatusFilter] = useState('Active') // Active | Completed | All
  const [search, setSearch] = useState('')

  const { data: projects, loading, error, refetch } = useCachedQuery('/api/projects?status=All', 'projects')

  if (loading && !projects) return <LoadingSpinner label="Loading projects..." />
  if (error && !projects) return <ErrorState message={error} onRetry={refetch} />

  const filtered = (projects || []).filter((p) => {
    if (statusFilter !== 'All' && p.status !== statusFilter) return false
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      return (
        p.title.toLowerCase().includes(q) ||
        p.project_code.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      )
    }
    return true
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Current Projects</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {filtered.length} {filtered.length === 1 ? 'project' : 'projects'}
          </p>
        </div>

        {staff && (
          <Link
            to="/projects/new"
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 ${
              !isOnline ? 'pointer-events-none opacity-50' : ''
            }`}
          >
            <Plus className="w-4 h-4" />
            New Project
          </Link>
        )}
      </div>

      {/* Filter Tabs + Search */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-3 sm:flex rounded-lg bg-slate-50 p-1">
          {['Active', 'Completed', 'All'].map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={statusFilter === tab}
              onClick={() => setStatusFilter(tab)}
              className={`px-1 sm:px-3.5 min-h-11 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === tab
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            aria-label="Search projects"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects found"
          description="Switch the status filter or create a new project."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((p) => (
            <Link
              key={p.id}
              to={`/projects/${p.id}`}
              className="bg-white border border-slate-200 rounded-xl p-5 hover:border-teal-300 hover:shadow-sm transition-all flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-slate-900 break-words">{p.title}</h2>
                    <p className="text-xs font-mono text-slate-500 mt-0.5">{p.project_code}</p>
                  </div>
                  <StatusBadge value={p.status} />
                </div>
                {p.description && (
                  <p className="text-sm text-slate-600 mt-2.5 line-clamp-2">{p.description}</p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    {p.member_count} {p.member_count === 1 ? 'member' : 'members'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <PackageCheck className="w-3.5 h-3.5 text-slate-400" />
                    {p.active_assignment_count} assigned
                  </span>
                </div>
                {p.overdue_count > 0 ? (
                  <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {p.overdue_count} overdue
                  </span>
                ) : (
                  <span className="text-slate-400">
                    {p.start_date ? `Started ${formatDate(p.start_date)}` : 'No start date'}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
