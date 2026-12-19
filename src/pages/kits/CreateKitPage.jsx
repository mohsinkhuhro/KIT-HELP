import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Boxes, AlertCircle } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { LoadingSpinner } from '../../components/common/EmptyState'

export function CreateKitPage() {
  const navigate = useNavigate()
  const { isOnline } = useNetwork()
  const toast = useToast()

  const [templates, setTemplates] = useState([])
  const [loading, setLoading] = useState(true)
  const [templateId, setTemplateId] = useState('')
  const [name, setName] = useState('')
  const [location, setLocation] = useState('Kit Shelf S1')
  const [notes, setNotes] = useState('')
  const [autoPopulate, setAutoPopulate] = useState(true)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    apiRequest('/api/kits/templates')
      .then((res) => {
        const list = res.data || []
        setTemplates(list)
        if (list[0]) {
          setTemplateId(String(list[0].id))
          setName(`${list[0].name} #${(list[0].kit_count || 0) + 1}`)
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  const handleTemplateChange = (val) => {
    setTemplateId(val)
    const tpl = templates.find((t) => String(t.id) === val)
    if (tpl) {
      setName(`${tpl.name} #${(tpl.kit_count || 0) + 1}`)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting || !isOnline) return
    setError('')
    setSubmitting(true)
    try {
      const res = await apiRequest('/api/kits', {
        method: 'POST',
        body: {
          template_id: Number(templateId),
          name: name.trim(),
          location: location.trim(),
          notes: notes.trim(),
          auto_populate: autoPopulate,
        },
      })
      toast.success(`Created kit ${res.data.kit_code}.`)
      navigate(`/kits/${res.data.id}`)
    } catch (err) {
      setError(err.message || 'Failed to create kit.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <LoadingSpinner label="Loading kit templates..." />

  const selectedTemplate = templates.find((t) => String(t.id) === templateId)

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <Link to="/kits" className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Create Physical Kit</h1>
          <p className="text-sm text-slate-500">Assemble a new kit instance with a unique ID and QR label.</p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <label htmlFor="kit-tpl" className="block text-sm font-medium text-slate-700">
            Kit Template <span className="text-rose-600">*</span>
          </label>
          <select
            id="kit-tpl"
            required
            value={templateId}
            onChange={(e) => handleTemplateChange(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">Select template...</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.template_code})
              </option>
            ))}
          </select>
        </div>

        {selectedTemplate && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
            <p className="font-semibold text-slate-700">Template Required Components:</p>
            {(selectedTemplate.items || []).map((i) => (
              <div key={i.id} className="flex justify-between text-slate-600">
                <span>{i.name}</span>
                <span className="font-mono font-semibold">×{i.required_quantity}</span>
              </div>
            ))}
          </div>
        )}

        <div>
          <label htmlFor="kit-name" className="block text-sm font-medium text-slate-700">
            Kit Label / Name <span className="text-rose-600">*</span>
          </label>
          <input
            id="kit-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label htmlFor="kit-loc" className="block text-sm font-medium text-slate-700">
            Storage Location
          </label>
          <input
            id="kit-loc"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label htmlFor="kit-notes" className="block text-sm font-medium text-slate-700">
            Notes
          </label>
          <textarea
            id="kit-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <label className="flex items-start gap-3 pt-1 cursor-pointer">
          <input
            type="checkbox"
            checked={autoPopulate}
            onChange={(e) => setAutoPopulate(e.target.checked)}
            className="mt-1 rounded border-slate-300 text-teal-700"
          />
          <div className="text-sm">
            <span className="font-medium text-slate-900">Allocate available stock automatically</span>
            <p className="text-xs text-slate-500">
              Pulls available items from inventory into this kit up to the template requirements.
            </p>
          </div>
        </label>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
          <Link to="/kits" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700">
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting || !isOnline || !templateId}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
          >
            <Boxes className="w-4 h-4" />
            {submitting ? 'Creating...' : 'Create Kit'}
          </button>
        </div>
      </form>
    </div>
  )
}
