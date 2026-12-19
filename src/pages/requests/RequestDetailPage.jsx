import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, XCircle, ArrowUpRight, Ban } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { formatDate, formatDateTime, hasStaffAccess } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ErrorState, LoadingSpinner } from '../../components/common/EmptyState'
import { ConfirmDialog } from '../../components/common/Modal'

export function RequestDetailPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const { isOnline } = useNetwork()
  const toast = useToast()
  const staff = hasStaffAccess(user)

  const [reqData, setReqData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [comment, setComment] = useState('')
  const [acting, setActing] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)

  const loadDetail = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest(`/api/requests/${id}`)
      setReqData(res.data)
    } catch (err) {
      setError(err.message || 'Could not load request.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDetail()
  }, [id])

  const handleDecision = async (action) => {
    if (acting || !isOnline) return
    setActing(true)
    try {
      await apiRequest(`/api/requests/${reqData.id}/${action}`, {
        method: 'POST',
        body: { comment: comment.trim() },
      })
      toast.success(`Request ${action === 'approve' ? 'approved' : 'declined'}.`)
      loadDetail()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setActing(false)
    }
  }

  const handleCancel = async () => {
    setActing(true)
    try {
      await apiRequest(`/api/requests/${reqData.id}/cancel`, { method: 'POST' })
      toast.success('Request cancelled.')
      setCancelOpen(false)
      loadDetail()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setActing(false)
    }
  }

  if (loading) return <LoadingSpinner label="Loading request details..." />
  if (error) return <ErrorState message={error} onRetry={loadDetail} />
  if (!reqData) return null

  const isOwner = reqData.requester_id === user?.id

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link to="/requests" className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 mt-0.5">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 font-mono">{reqData.request_code}</h1>
              <StatusBadge value={reqData.status} />
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              Submitted {formatDateTime(reqData.created_at)} by {reqData.requester_name}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {staff && reqData.status === 'Approved' && (
            <Link
              to={`/operations/checkout?requestId=${reqData.id}`}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 ${
                !isOnline ? 'pointer-events-none opacity-50' : ''
              }`}
            >
              <ArrowUpRight className="w-4 h-4" />
              Fulfill via Check-Out
            </Link>
          )}
          {isOwner && reqData.status === 'Pending' && (
            <button
              type="button"
              onClick={() => setCancelOpen(true)}
              disabled={!isOnline || acting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-sm font-medium hover:bg-rose-100 disabled:opacity-50"
            >
              <Ban className="w-4 h-4" />
              Cancel Request
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs font-medium text-slate-500">Requested Resource</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {reqData.kit_name || reqData.item_name} (Qty: {reqData.quantity})
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Current Store Availability: <strong>{reqData.available_quantity ?? '—'}</strong>
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Project</p>
            {reqData.project_id ? (
              <Link to={`/projects/${reqData.project_id}`} className="font-semibold text-teal-700 hover:underline mt-0.5 block">
                {reqData.project_title} ({reqData.project_code})
              </Link>
            ) : (
              <p className="font-semibold text-slate-900 mt-0.5">
                {reqData.proposed_project_title} <span className="text-xs text-slate-500">(Proposed)</span>
              </p>
            )}
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Needed Dates</p>
            <p className="text-slate-900 mt-0.5">
              {formatDate(reqData.needed_from)} {reqData.needed_until ? `→ ${formatDate(reqData.needed_until)}` : ''}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Requester</p>
            <p className="text-slate-900 mt-0.5">
              {reqData.requester_name} ({reqData.requester_role})
            </p>
            <p className="text-xs text-slate-500">{reqData.requester_email}</p>
          </div>
        </div>

        {reqData.purpose && (
          <div className="pt-3 border-t border-slate-100 text-sm">
            <p className="text-xs font-medium text-slate-500">Purpose / Notes</p>
            <p className="text-slate-700 mt-1">{reqData.purpose}</p>
          </div>
        )}

        {reqData.decision_by_name && (
          <div className="pt-3 border-t border-slate-100 text-sm bg-slate-50 -mx-6 -mb-6 p-6 rounded-b-xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Staff Decision</p>
            <p className="text-slate-800 mt-1">
              {reqData.status} by <strong>{reqData.decision_by_name}</strong> on {formatDateTime(reqData.decision_at)}
            </p>
            {reqData.decision_comment && (
              <p className="text-slate-600 mt-1 italic">"{reqData.decision_comment}"</p>
            )}
            {reqData.fulfilled_transaction_ref && (
              <p className="text-xs text-emerald-700 font-mono mt-1.5">
                Fulfilled Transaction: {reqData.fulfilled_transaction_ref}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Staff Approval Controls */}
      {staff && reqData.status === 'Pending' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Review & Decision</h2>
          <p className="text-xs text-slate-500">
            Approving a request does not change stock. Stock updates only when fulfilled via Check-Out.
          </p>
          <div>
            <label htmlFor="req-decision-comment" className="block text-xs font-medium text-slate-700">
              Decision Comment (optional)
            </label>
            <textarea
              id="req-decision-comment"
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Add pickup instructions or reason for decline..."
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => handleDecision('approve')}
              disabled={!isOnline || acting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              Approve Request
            </button>
            <button
              type="button"
              onClick={() => handleDecision('decline')}
              disabled={!isOnline || acting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 text-sm font-medium hover:bg-rose-100 disabled:opacity-50"
            >
              <XCircle className="w-4 h-4" />
              Decline Request
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancel}
        loading={acting}
        destructive
        title="Cancel Pending Request"
        message={`Cancel request ${reqData.request_code}?`}
        confirmLabel="Cancel Request"
      />
    </div>
  )
}
