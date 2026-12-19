import React, { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Edit, CheckCircle2, ArrowUpRight, Users, AlertTriangle } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useCachedQuery } from '../../hooks/useCachedQuery'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { formatDate, hasStaffAccess } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ErrorState, LoadingSpinner } from '../../components/common/EmptyState'
import { Modal } from '../../components/common/Modal'

export function ProjectDetailPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const { isOnline } = useNetwork()
  const toast = useToast()
  const staff = hasStaffAccess(user)

  const { data: project, loading, error, refetch } = useCachedQuery(`/api/projects/${id}`, `project_${id}`)

  const [completeModalOpen, setCompleteModalOpen] = useState(false)
  const [outstandingList, setOutstandingList] = useState([])
  const [dispositions, setDispositions] = useState({})
  const [completing, setCompleting] = useState(false)

  if (loading && !project) return <LoadingSpinner label="Loading project details..." />
  if (error && !project) return <ErrorState message={error} onRetry={refetch} />
  if (!project) return null

  const startCompletion = async () => {
    if (!isOnline || completing) return
    setCompleting(true)
    try {
      await apiRequest(`/api/projects/${project.id}/complete`, {
        method: 'POST',
        body: {},
      })
      toast.success(`Project "${project.title}" marked Completed.`)
      refetch()
    } catch (err) {
      if (err.code === 'OUTSTANDING_ASSIGNMENTS' && err.details?.outstanding_assignments) {
        const list = err.details.outstanding_assignments
        setOutstandingList(list)
        const init = {}
        list.forEach((a) => {
          init[a.id] = { disposition: 'Returned', notes: '' }
        })
        setDispositions(init)
        setCompleteModalOpen(true)
      } else {
        toast.error(err.message)
      }
    } finally {
      setCompleting(false)
    }
  }

  const submitDispositions = async (e) => {
    e.preventDefault()
    if (!isOnline || completing) return
    setCompleting(true)
    try {
      const payload = {
        dispositions: outstandingList.map((a) => ({
          assignment_id: a.id,
          disposition: dispositions[a.id]?.disposition || 'Returned',
          notes: dispositions[a.id]?.notes || '',
        })),
      }
      await apiRequest(`/api/projects/${project.id}/complete`, {
        method: 'POST',
        body: payload,
      })
      toast.success('Assigned resources resolved and project marked Completed.')
      setCompleteModalOpen(false)
      refetch()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setCompleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link to="/projects" className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 mt-0.5">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{project.title}</h1>
              <StatusBadge value={project.status} />
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              <span className="font-mono">{project.project_code}</span>
              {project.start_date ? ` · Start: ${formatDate(project.start_date)}` : ''}
              {project.end_date ? ` · End: ${formatDate(project.end_date)}` : ''}
            </p>
          </div>
        </div>

        {staff && (
          <div className="flex flex-wrap items-center gap-2">
            {project.status === 'Active' && (
              <>
                <Link
                  to={`/operations/checkout?projectId=${project.id}`}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 ${
                    !isOnline ? 'pointer-events-none opacity-50' : ''
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4" />
                  Assign Resource
                </Link>
                <button
                  type="button"
                  onClick={startCompletion}
                  disabled={!isOnline || completing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Mark Completed
                </button>
              </>
            )}
            <Link
              to={`/projects/${project.id}/edit`}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 ${
                !isOnline ? 'pointer-events-none opacity-50' : ''
              }`}
            >
              <Edit className="w-4 h-4" />
              Edit
            </Link>
          </div>
        )}
      </div>

      {project.description && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 text-sm text-slate-700">
          {project.description}
        </div>
      )}

      {/* Assigned Kits & Items */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Assigned Kits & Inventory Items ({project.assignments?.length || 0})
          </h2>
        </div>
        {(project.assignments || []).length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No kits or items have been assigned to this project yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-2.5 px-4">Resource</th>
                  <th className="py-2.5 px-4 text-right">Qty</th>
                  <th className="py-2.5 px-4">Responsible Person</th>
                  <th className="py-2.5 px-4 hidden md:table-cell">Assigned</th>
                  <th className="py-2.5 px-4 hidden md:table-cell">Expected Return</th>
                  <th className="py-2.5 px-4">Status</th>
                  {staff && <th className="py-2.5 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {project.assignments.map((a) => (
                  <tr key={a.id} className={a.is_overdue ? 'bg-rose-50/40' : ''}>
                    <td className="py-3 px-4">
                      {a.resource_type === 'kit' ? (
                        <Link to={`/kits/${a.kit_id}`} className="font-medium text-teal-700 hover:underline">
                          {a.kit_name} ({a.kit_code})
                        </Link>
                      ) : a.resource_type === 'unit' ? (
                        <Link to={`/units/${a.unit_id}`} className="font-medium text-teal-700 hover:underline">
                          {a.item_name} — {a.unit_code}
                        </Link>
                      ) : (
                        <Link to={`/inventory/${a.item_id}`} className="font-medium text-teal-700 hover:underline">
                          {a.item_name} ({a.item_code})
                        </Link>
                      )}
                      <p className="text-xs font-mono text-slate-400">{a.assignment_code}</p>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      <span className="font-semibold text-slate-900">
                        {a.status === 'Active' ? a.quantity_outstanding : a.quantity_assigned}
                      </span>
                      {a.status === 'Active' && a.quantity_returned > 0 && (
                        <span className="text-xs text-slate-400 block">of {a.quantity_assigned}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{a.responsible_user_name}</td>
                    <td className="py-3 px-4 text-slate-500 hidden md:table-cell">{formatDate(a.checked_out_at)}</td>
                    <td className="py-3 px-4 text-slate-500 hidden md:table-cell">{formatDate(a.expected_return_date)}</td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1">
                        <StatusBadge value={a.status} />
                        {Boolean(a.is_overdue) && <StatusBadge value="Overdue" />}
                      </div>
                    </td>
                    {staff && (
                      <td className="py-3 px-4 text-right">
                        {(a.status === 'Active' || a.status === 'Retained') && (
                          <Link
                            to={`/operations/checkin?assignmentId=${a.id}`}
                            className={`text-xs font-semibold text-teal-700 hover:underline ${
                              !isOnline ? 'pointer-events-none opacity-50' : ''
                            }`}
                          >
                            Check-In
                          </Link>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Project Members */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <Users className="w-4 h-4 text-teal-700" />
          <h2 className="text-sm font-semibold text-slate-900">
            Project Members ({project.members?.length || 0})
          </h2>
        </div>
        {(project.members || []).length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No members assigned to this project.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {project.members.map((m) => (
              <li key={m.id} className="px-5 py-3 flex items-center justify-between">
                <div>
                  <p className="font-medium text-slate-900">{m.name}</p>
                  <p className="text-xs text-slate-500">{m.email} · {m.user_code}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-md">
                    {m.role_in_project}
                  </span>
                  <StatusBadge value={m.role} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Project Completion Outstanding Assignment Resolution Modal */}
      <Modal
        open={completeModalOpen}
        onClose={() => setCompleteModalOpen(false)}
        title="Resolve Assigned Resources Before Completion"
        subtitle="The following kits and items are still assigned to this project. Confirm the disposition of each resource."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={submitDispositions} className="space-y-4">
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Returning items restores availability. Marking items Consumed or Lost updates store on-hand counts automatically.
            </span>
          </div>

          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {outstandingList.map((a) => (
              <div key={a.id} className="border border-slate-200 rounded-lg p-3.5 space-y-2.5 bg-slate-50">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {a.kit_name || a.item_name} {a.unit_code ? `(${a.unit_code})` : ''}
                    </p>
                    <p className="text-xs text-slate-500">
                      Qty: {a.quantity_outstanding} · Holder: {a.responsible_user_name}
                    </p>
                  </div>
                  <select
                    value={dispositions[a.id]?.disposition || 'Returned'}
                    onChange={(e) =>
                      setDispositions((prev) => ({
                        ...prev,
                        [a.id]: { ...prev[a.id], disposition: e.target.value },
                      }))
                    }
                    aria-label={`Disposition for ${a.kit_name || a.item_name}`}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium"
                  >
                    <option value="Returned">Returned to Store</option>
                    <option value="Consumed">Consumed in Project</option>
                    <option value="Lost">Lost</option>
                    <option value="Retained">Retained by Team</option>
                  </select>
                </div>
                <input
                  type="text"
                  placeholder="Optional disposition notes..."
                  value={dispositions[a.id]?.notes || ''}
                  onChange={(e) =>
                    setDispositions((prev) => ({
                      ...prev,
                      [a.id]: { ...prev[a.id], notes: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setCompleteModalOpen(false)}
              className="px-3.5 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={completing}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {completing ? 'Completing...' : 'Confirm & Complete Project'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
