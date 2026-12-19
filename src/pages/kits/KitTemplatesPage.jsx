import React, { useEffect, useState } from 'react'
import { Plus, Layers, Edit, Trash2, Upload, AlertCircle } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useCachedQuery } from '../../hooks/useCachedQuery'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { hasStaffAccess } from '../../utils/formatters'
import { EmptyState, ErrorState, LoadingSpinner } from '../../components/common/EmptyState'
import { Modal } from '../../components/common/Modal'

export function KitTemplatesPage() {
  const { user } = useAuth()
  const { isOnline } = useNetwork()
  const toast = useToast()
  const staff = hasStaffAccess(user)

  const { data: templates, loading, error, refetch } = useCachedQuery('/api/kits/templates', 'kit_templates')
  const [inventoryItems, setInventoryItems] = useState([])

  const [modalOpen, setModalOpen] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [rows, setRows] = useState([{ item_id: '', required_quantity: 1 }])
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!staff || !navigator.onLine) return
    apiRequest('/api/inventory?limit=500')
      .then((res) => setInventoryItems(res.data?.items || []))
      .catch(() => {})
  }, [staff])

  const openCreate = () => {
    setEditingTemplate(null)
    setName('')
    setDescription('')
    setImageUrl('')
    setRows([{ item_id: inventoryItems[0]?.id || '', required_quantity: 1 }])
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (tpl) => {
    setEditingTemplate(tpl)
    setName(tpl.name)
    setDescription(tpl.description || '')
    setImageUrl(tpl.image_url || '')
    setRows(
      (tpl.items || []).map((i) => ({
        item_id: i.item_id,
        required_quantity: i.required_quantity,
      }))
    )
    setFormError('')
    setModalOpen(true)
  }

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const fd = new FormData()
      fd.append('image', file)
      const res = await apiRequest('/api/inventory/upload-image', { method: 'POST', body: fd })
      setImageUrl(res.data.image_url)
    } catch (err) {
      setFormError(err.message)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving || !isOnline) return
    setFormError('')
    setSaving(true)
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        image_url: imageUrl,
        items: rows.map((r) => ({
          item_id: Number(r.item_id),
          required_quantity: Number(r.required_quantity),
        })),
      }
      if (editingTemplate) {
        await apiRequest(`/api/kits/templates/${editingTemplate.id}`, { method: 'PUT', body: payload })
        toast.success(`Updated template "${payload.name}".`)
      } else {
        await apiRequest('/api/kits/templates', { method: 'POST', body: payload })
        toast.success(`Created kit template "${payload.name}".`)
      }
      setModalOpen(false)
      refetch()
    } catch (err) {
      setFormError(err.message || 'Failed to save template.')
    } finally {
      setSaving(false)
    }
  }

  if (loading && !templates) return <LoadingSpinner label="Loading kit templates..." />
  if (error && !templates) return <ErrorState message={error} onRetry={refetch} />

  const list = templates || []

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Kit Templates</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Blueprints defining the required components and quantities for each physical robotics kit.
          </p>
        </div>

        {staff && (
          <button
            type="button"
            onClick={openCreate}
            disabled={!isOnline}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            New Kit Template
          </button>
        )}
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No kit templates defined"
          description="Create a template to standardize components inside Learn O Bots kits."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {list.map((tpl) => (
            <div key={tpl.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {tpl.image_url ? (
                      <img src={tpl.image_url} alt={tpl.name} className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0" />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                        <Layers className="w-5 h-5" />
                      </div>
                    )}
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">{tpl.name}</h2>
                      <p className="text-xs font-mono text-slate-500">
                        {tpl.template_code} · {tpl.kit_count} physical kit(s)
                      </p>
                    </div>
                  </div>

                  {staff && (
                    <button
                      type="button"
                      onClick={() => openEdit(tpl)}
                      disabled={!isOnline}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Edit className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  )}
                </div>

                {tpl.description && <p className="text-sm text-slate-600 mt-3">{tpl.description}</p>}

                <div className="mt-4 pt-3 border-t border-slate-100">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Required Contents
                  </p>
                  <ul className="space-y-1.5 text-sm">
                    {(tpl.items || []).map((item) => (
                      <li key={item.id} className="flex items-center justify-between text-slate-700">
                        <span>{item.name}</span>
                        <span className="font-mono text-xs font-semibold bg-slate-100 px-2 py-0.5 rounded">
                          ×{item.required_quantity} {item.unit_of_measure}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTemplate ? 'Edit Kit Template' : 'Create Kit Template'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label htmlFor="tpl-name" className="block text-sm font-medium text-slate-700">
              Template Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="tpl-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Obstacle Avoidance Robotics Kit"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="tpl-desc" className="block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              id="tpl-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Template Image</label>
            <div className="flex items-center gap-3">
              {imageUrl && (
                <img src={imageUrl} alt="Template preview" className="w-12 h-12 rounded-lg object-cover border border-slate-200" />
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Image
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700">
                Required Items <span className="text-rose-600">*</span>
              </label>
              <button
                type="button"
                onClick={() => setRows([...rows, { item_id: inventoryItems[0]?.id || '', required_quantity: 1 }])}
                className="text-xs font-medium text-teal-700 hover:text-teal-800"
              >
                + Add Component
              </button>
            </div>

            {rows.map((r, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <select
                  required
                  value={r.item_id}
                  onChange={(e) => {
                    const next = [...rows]
                    next[idx].item_id = e.target.value
                    setRows(next)
                  }}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Select inventory item...</option>
                  {inventoryItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.item_code})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  required
                  value={r.required_quantity}
                  onChange={(e) => {
                    const next = [...rows]
                    next[idx].required_quantity = e.target.value
                    setRows(next)
                  }}
                  className="w-20 rounded-lg border border-slate-300 px-2.5 py-2 text-sm tabular-nums"
                  aria-label="Required quantity"
                />
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                    className="p-2 text-slate-400 hover:text-rose-600"
                    aria-label="Remove row"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingTemplate ? 'Save Template' : 'Create Template'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
