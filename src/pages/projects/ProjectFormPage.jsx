import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Save, AlertCircle } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { LoadingSpinner } from '../../components/common/EmptyState'

export function ProjectFormPage({ mode = 'create' }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const { isOnline } = useNetwork()
  const toast = useToast()
  const isEdit = mode === 'edit'

  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [selectedMembers, setSelectedMembers] = useState(new Map()) // userId -> role_in_project

  useEffect(() => {
    const load = async () => {
      try {
        const dirRes = await apiRequest('/api/users/directory')
        setUsers(dirRes.data || [])

        if (isEdit) {
          const prjRes = await apiRequest(`/api/projects/${id}`)
          const p = prjRes.data
          setTitle(p.title || '')
          setDescription(p.description || '')
          setStartDate(p.start_date || '')
          setEndDate(p.end_date || '')
          const map = new Map()
          ;(p.members || []).forEach((m) => map.set(m.user_id, m.role_in_project || 'Member'))
          setSelectedMembers(map)
        }
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [id, isEdit])

  const toggleMember = (userId) => {
    setSelectedMembers((prev) => {
      const next = new Map(prev)
      if (next.has(userId)) {
        next.delete(userId)
      } else {
        next.set(userId, 'Member')
      }
      return next
    })
  }

  const updateMemberRole = (userId, role) => {
    setSelectedMembers((prev) => {
      const next = new Map(prev)
      next.set(userId, role)
      return next
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting || !isOnline) return
    setError('')
    setSubmitting(true)

    const member_ids = Array.from(selectedMembers.entries()).map(([user_id, role_in_project]) => ({
      user_id,
      role_in_project,
    }))

    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        start_date: startDate || null,
        end_date: endDate || null,
        member_ids,
      }
      if (isEdit) {
        const res = await apiRequest(`/api/projects/${id}`, { method: 'PUT', body: payload })
        toast.success(`Project "${res.data.title}" updated.`)
        navigate(`/projects/${res.data.id}`)
      } else {
        const res = await apiRequest('/api/projects', { method: 'POST', body: payload })
        toast.success(`Project "${res.data.title}" created.`)
        navigate(`/projects/${res.data.id}`)
      }
    } catch (err) {
      setError(err.message || 'Failed to save project.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <LoadingSpinner label="Loading project form..." />

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <Link
          to={isEdit ? `/projects/${id}` : '/projects'}
          className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900">{isEdit ? 'Edit Project' : 'Create New Project'}</h1>
          <p className="text-sm text-slate-500">Only active registered Learn O Bots users can be assigned as members.</p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <label htmlFor="prj-title" className="block text-sm font-medium text-slate-700">
            Project Title <span className="text-rose-600">*</span>
          </label>
          <input
            id="prj-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Autonomous Line Follower Competition 2026"
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="prj-desc" className="block text-sm font-medium text-slate-700">
            Description
          </label>
          <textarea
            id="prj-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prj-start" className="block text-sm font-medium text-slate-700">
              Start Date (optional)
            </label>
            <input
              id="prj-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prj-end" className="block text-sm font-medium text-slate-700">
              End Date (optional)
            </label>
            <input
              id="prj-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">
            Project Members ({selectedMembers.size} selected)
          </label>
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {users.map((u) => {
              const checked = selectedMembers.has(u.id)
              return (
                <div key={u.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50">
                  <label className="flex items-center gap-2.5 cursor-pointer text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMember(u.id)}
                      className="rounded border-slate-300 text-teal-700"
                    />
                    <span className="font-medium text-slate-900">{u.name}</span>
                    <span className="text-xs text-slate-500">({u.role})</span>
                  </label>
                  {checked && (
                    <input
                      type="text"
                      value={selectedMembers.get(u.id) || ''}
                      onChange={(e) => updateMemberRole(u.id, e.target.value)}
                      placeholder="Role in project"
                      aria-label={`Project role for ${u.name}`}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs w-40"
                    />
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
          <Link
            to={isEdit ? `/projects/${id}` : '/projects'}
            className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting || !isOnline}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Project'}
          </button>
        </div>
      </form>
    </div>
  )
}
