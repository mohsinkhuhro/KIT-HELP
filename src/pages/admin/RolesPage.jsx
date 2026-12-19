import React, { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ErrorState, LoadingSpinner } from '../../components/common/EmptyState'

const ROLE_DESCRIPTIONS = [
  {
    role: 'Admin',
    summary: 'Full system access: user & role management, inventory, kits, projects, check-in/out, immutable audit log, and settings.',
  },
  {
    role: 'Staff',
    summary: 'Store operations: manage inventory & kits, manage projects, approve/decline requests, perform check-out & check-in, approve pending users.',
  },
  {
    role: 'Manager',
    summary: 'Operational oversight: read-only access to dashboards, inventory, kits, projects, and audit log (unless granted Staff privileges).',
  },
  {
    role: 'Member',
    summary: 'Students, trainers & volunteers: view stock, kits, and current projects; submit and cancel own equipment requests.',
  },
]

export function RolesPage() {
  const { user: currentUser } = useAuth()
  const { isOnline, reconnectCount } = useNetwork()
  const toast = useToast()

  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [savingId, setSavingId] = useState(null)

  const loadUsers = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest('/api/users')
      setUsers(res.data || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadUsers()
  }, [reconnectCount])

  const updateUserRole = async (userId, role, isStaffDual = false) => {
    if (!isOnline || savingId) return
    setSavingId(userId)
    try {
      await apiRequest(`/api/users/${userId}/role`, {
        method: 'PATCH',
        body: { role, is_staff_dual: isStaffDual },
      })
      toast.success('Role assignment updated and logged.')
      loadUsers()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Role Management</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Server-enforced role permissions across all Learn O Bots user accounts.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {ROLE_DESCRIPTIONS.map((item) => (
          <div key={item.role} className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-1.5">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              <StatusBadge value={item.role} />
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{item.summary}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <LoadingSpinner label="Loading user roles..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadUsers} />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Assigned Role</th>
                  <th className="py-3 px-4">Manager + Staff Privilege</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{u.name}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={u.status} />
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        disabled={!isOnline || savingId === u.id || u.id === currentUser?.id}
                        onChange={(e) => updateUserRole(u.id, e.target.value, false)}
                        aria-label={`Role for ${u.name}`}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm disabled:opacity-50"
                      >
                        <option value="Admin">Admin</option>
                        <option value="Staff">Staff</option>
                        <option value="Manager">Manager</option>
                        <option value="Member">Member</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      {u.role === 'Manager' ? (
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={u.is_staff_dual}
                            disabled={!isOnline || savingId === u.id}
                            onChange={(e) => updateUserRole(u.id, 'Manager', e.target.checked)}
                            className="rounded border-slate-300 text-teal-700"
                          />
                          <span>Grant Staff check-out/in rights</span>
                        </label>
                      ) : (
                        <span className="text-xs text-slate-400">Applies to Manager role</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
