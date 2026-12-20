import React, { useEffect, useState } from 'react'
import { Save, DatabaseBackup } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { ErrorState, LoadingSpinner } from '../../components/common/EmptyState'

export function SettingsPage() {
  const { isOnline } = useNetwork()
  const toast = useToast()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [backingUp, setBackingUp] = useState(false)

  const [form, setForm] = useState({
    organization_name: 'Learn O Bots',
    session_inactivity_minutes: '30',
    default_low_stock_threshold: '5',
    allow_incomplete_kit_checkout: 'false',
  })

  const loadSettings = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest('/api/settings')
      setForm((prev) => ({ ...prev, ...res.data }))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadSettings()
  }, [])

  const handleSave = async (e) => {
    e.preventDefault()
    if (saving || !isOnline) return
    setSaving(true)
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: {
          organization_name: form.organization_name,
          session_inactivity_minutes: Number(form.session_inactivity_minutes),
          default_low_stock_threshold: Number(form.default_low_stock_threshold),
          allow_incomplete_kit_checkout: form.allow_incomplete_kit_checkout === 'true',
        },
      })
      toast.success('Application settings saved.')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleBackup = async () => {
    if (backingUp || !isOnline) return
    setBackingUp(true)
    try {
      const res = await apiRequest('/api/settings/backup', { method: 'POST' })
      toast.success(`Backup created: ${res.data.backup_file}`)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBackingUp(false)
    }
  }

  if (loading) return <LoadingSpinner label="Loading settings..." />
  if (error) return <ErrorState message={error} onRetry={loadSettings} />

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Application Settings</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Configure session timeouts, default thresholds, kit policies, and database backups without code changes.
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <label htmlFor="set-org" className="block text-sm font-medium text-slate-700">
            Organization Name
          </label>
          <input
            id="set-org"
            type="text"
            required
            value={form.organization_name}
            onChange={(e) => setForm({ ...form, organization_name: e.target.value })}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-timeout" className="block text-sm font-medium text-slate-700">
              Session Inactivity Timeout (minutes)
            </label>
            <input
              id="set-timeout"
              type="number"
              min={5}
              max={1440}
              required
              value={form.session_inactivity_minutes}
              onChange={(e) => setForm({ ...form, session_inactivity_minutes: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="set-threshold" className="block text-sm font-medium text-slate-700">
              Default Low-Stock Threshold
            </label>
            <input
              id="set-threshold"
              type="number"
              min={0}
              max={10000}
              required
              value={form.default_low_stock_threshold}
              onChange={(e) => setForm({ ...form, default_low_stock_threshold: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
        </div>

        <div className="pt-2">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={form.allow_incomplete_kit_checkout === 'true'}
              onChange={(e) =>
                setForm({ ...form, allow_incomplete_kit_checkout: e.target.checked ? 'true' : 'false' })
              }
              className="mt-1 rounded border-slate-300 text-teal-700"
            />
            <div className="text-sm">
              <span className="font-medium text-slate-900">Allow check-out of incomplete kits</span>
              <p className="text-xs text-slate-500">
                When disabled (recommended), Staff must restock missing kit components before checking out a kit.
              </p>
            </div>
          </label>
        </div>

        <div className="pt-4 border-t border-slate-200 flex justify-end">
          <button
            type="submit"
            disabled={saving || !isOnline}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Database Backup</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Create an immediate verified snapshot of the SQLite database in the configured backup directory.
          </p>
        </div>
        <button
          type="button"
          onClick={handleBackup}
          disabled={backingUp || !isOnline}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 shrink-0"
        >
          <DatabaseBackup className="w-4 h-4 text-teal-700" />
          {backingUp ? 'Backing up...' : 'Run Backup Now'}
        </button>
      </div>
    </div>
  )
}
