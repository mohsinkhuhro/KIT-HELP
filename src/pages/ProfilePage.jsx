import React, { useState } from 'react'
import { Save, AlertCircle } from 'lucide-react'
import { apiRequest } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useNetwork } from '../context/NetworkContext'
import { useToast } from '../context/ToastContext'
import { StatusBadge } from '../components/common/StatusBadge'

export function ProfilePage() {
  const { user, refreshUser } = useAuth()
  const { isOnline } = useNetwork()
  const toast = useToast()

  const [name, setName] = useState(user?.name || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving || !isOnline) return
    setError('')
    setSaving(true)
    try {
      const body = { name: name.trim(), phone: phone.trim() }
      if (newPassword) {
        body.current_password = currentPassword
        body.new_password = newPassword
      }
      await apiRequest('/api/auth/me', { method: 'PATCH', body })
      await refreshUser()
      setCurrentPassword('')
      setNewPassword('')
      toast.success('Profile updated.')
    } catch (err) {
      setError(err.message || 'Update failed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">My Profile</h1>
        <p className="text-sm text-slate-500 mt-0.5">Manage your contact details and account password.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-900">{user?.email}</p>
          <p className="text-xs font-mono text-slate-500 mt-0.5">{user?.user_code}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge value={user?.role} />
          <StatusBadge value={user?.status} />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        {error && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="prof-name" className="block text-sm font-medium text-slate-700">Full Name *</label>
          <input
            id="prof-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label htmlFor="prof-phone" className="block text-sm font-medium text-slate-700">Phone</label>
          <input
            id="prof-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="pt-3 border-t border-slate-200 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Change Password (optional)</p>
          <div>
            <label htmlFor="prof-cur-pw" className="block text-xs font-medium text-slate-700">Current Password</label>
            <input
              id="prof-cur-pw"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-new-pw" className="block text-xs font-medium text-slate-700">New Password</label>
            <input
              id="prof-new-pw"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 chars, letter + number"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving || !isOnline}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </div>
  )
}
