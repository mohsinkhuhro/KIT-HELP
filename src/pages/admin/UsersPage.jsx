import React, { useEffect, useState } from 'react'
import { UserPlus, CheckCircle, UserCheck, UserX, Search, AlertCircle } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { formatDate, isAdmin } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { EmptyState, ErrorState, LoadingSpinner } from '../../components/common/EmptyState'
import { ConfirmDialog, Modal } from '../../components/common/Modal'

export function UsersPage() {
  const { user: currentUser } = useAuth()
  const { isOnline, reconnectCount } = useNetwork()
  const toast = useToast()
  const admin = isAdmin(currentUser)

  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [search, setSearch] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [newUser, setNewUser] = useState({ name: '', email: '', phone: '', role: 'Member', password: '' })
  const [createError, setCreateError] = useState('')
  const [creating, setCreating] = useState(false)

  const [confirmTarget, setConfirmTarget] = useState(null) // { user, nextStatus }
  const [acting, setActing] = useState(false)

  const loadUsers = async () => {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams()
      if (statusFilter !== 'All') qs.set('status', statusFilter)
      if (search.trim()) qs.set('search', search.trim())
      const res = await apiRequest(`/api/users?${qs.toString()}`)
      setUsers(res.data || [])
    } catch (err) {
      setError(err.message || 'Failed to load users.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadUsers()
  }, [statusFilter, reconnectCount])

  const handleApprove = async (u) => {
    if (!isOnline || acting) return
    setActing(true)
    try {
      await apiRequest(`/api/users/${u.id}/approve`, { method: 'PATCH', body: {} })
      toast.success(`Approved ${u.name}. They can now sign in.`)
      loadUsers()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setActing(false)
    }
  }

  const handleToggleStatus = async () => {
    if (!confirmTarget) return
    setActing(true)
    try {
      await apiRequest(`/api/users/${confirmTarget.user.id}/status`, {
        method: 'PATCH',
        body: { status: confirmTarget.nextStatus },
      })
      toast.success(`Updated ${confirmTarget.user.name} status to ${confirmTarget.nextStatus}.`)
      setConfirmTarget(null)
      loadUsers()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setActing(false)
    }
  }

  const handleCreateUser = async (e) => {
    e.preventDefault()
    if (creating || !isOnline) return
    setCreateError('')
    setCreating(true)
    try {
      await apiRequest('/api/users', { method: 'POST', body: newUser })
      toast.success(`Created active account for ${newUser.name}.`)
      setCreateOpen(false)
      setNewUser({ name: '', email: '', phone: '', role: 'Member', password: '' })
      loadUsers()
    } catch (err) {
      setCreateError(err.message)
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">User Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Approve pending registrations, manage user accounts, and control store access.
          </p>
        </div>

        {admin && (
          <button
            type="button"
            onClick={() => {
              setCreateError('')
              setCreateOpen(true)
            }}
            disabled={!isOnline}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
          >
            <UserPlus className="w-4 h-4" />
            Create User
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {['All', 'pending', 'active', 'deactivated'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                statusFilter === tab ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            loadUsers()
          }}
          className="flex gap-2"
        >
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email..."
              className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button type="submit" className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium">
            Search
          </button>
        </form>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading users..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadUsers} />
      ) : users.length === 0 ? (
        <EmptyState title="No users found" description="Try adjusting the status filter or search query." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 hidden md:table-cell">Joined</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className={u.status === 'pending' ? 'bg-amber-50/40' : ''}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{u.name}</p>
                      <p className="text-xs text-slate-500">
                        {u.email} · <span className="font-mono">{u.user_code}</span>
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge value={u.role} />
                        {u.is_staff_dual && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                            +Staff
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={u.status} />
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 hidden md:table-cell">
                      {formatDate(u.created_at)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {u.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleApprove(u)}
                            disabled={!isOnline || acting}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-50"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            Approve
                          </button>
                        )}
                        {admin && u.status === 'active' && u.id !== currentUser?.id && (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ user: u, nextStatus: 'deactivated' })}
                            disabled={!isOnline}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-medium hover:bg-rose-100 disabled:opacity-50"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            Deactivate
                          </button>
                        )}
                        {admin && u.status === 'deactivated' && (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ user: u, nextStatus: 'active' })}
                            disabled={!isOnline}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-medium hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            Reactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Active User Account">
        <form onSubmit={handleCreateUser} className="space-y-3.5">
          {createError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{createError}</span>
            </div>
          )}
          <div>
            <label htmlFor="cu-name" className="block text-xs font-medium text-slate-700">Full Name *</label>
            <input
              id="cu-name"
              type="text"
              required
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="cu-email" className="block text-xs font-medium text-slate-700">Email *</label>
            <input
              id="cu-email"
              type="email"
              required
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cu-phone" className="block text-xs font-medium text-slate-700">Phone</label>
              <input
                id="cu-phone"
                type="tel"
                value={newUser.phone}
                onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="cu-role" className="block text-xs font-medium text-slate-700">Role *</label>
              <select
                id="cu-role"
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="Member">Member</option>
                <option value="Staff">Staff</option>
                <option value="Manager">Manager</option>
                <option value="Admin">Admin</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="cu-pw" className="block text-xs font-medium text-slate-700">Initial Password *</label>
            <input
              id="cu-pw"
              type="password"
              required
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              placeholder="Min 8 chars, letter + number"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg">
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleToggleStatus}
        loading={acting}
        destructive={confirmTarget?.nextStatus === 'deactivated'}
        title={confirmTarget?.nextStatus === 'deactivated' ? 'Deactivate User' : 'Reactivate User'}
        message={
          confirmTarget?.nextStatus === 'deactivated'
            ? `Deactivating ${confirmTarget?.user.name} immediately ends their active sessions and blocks sign-in.`
            : `Reactivate account for ${confirmTarget?.user.name}?`
        }
        confirmLabel={confirmTarget?.nextStatus === 'deactivated' ? 'Deactivate' : 'Reactivate'}
      />
    </div>
  )
}
