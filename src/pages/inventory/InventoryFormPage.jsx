import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Save, Upload, AlertCircle } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { LoadingSpinner } from '../../components/common/EmptyState'

export function InventoryFormPage({ mode = 'create' }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const { isOnline } = useNetwork()
  const toast = useToast()
  const isEdit = mode === 'edit'

  const [loading, setLoading] = useState(isEdit)
  const [submitting, setSubmitting] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [error, setError] = useState('')

  const [form, setForm] = useState({
    item_code: '',
    name: '',
    category: '',
    description: '',
    image_url: '',
    unit_of_measure: 'pcs',
    quantity_on_hand: 0,
    storage_location: '',
    purchase_date: '',
    purchase_cost: '',
    low_stock_threshold: 5,
    track_individually: false,
    status: 'In Stock',
  })

  useEffect(() => {
    if (!isEdit) return
    setLoading(true)
    apiRequest(`/api/inventory/${id}`)
      .then((res) => {
        const d = res.data
        setForm({
          item_code: d.item_code || '',
          name: d.name || '',
          category: d.category || '',
          description: d.description || '',
          image_url: d.image_url || '',
          unit_of_measure: d.unit_of_measure || 'pcs',
          quantity_on_hand: d.quantity_on_hand ?? 0,
          storage_location: d.storage_location || '',
          purchase_date: d.purchase_date || '',
          purchase_cost: d.purchase_cost ?? '',
          low_stock_threshold: d.low_stock_threshold ?? 5,
          track_individually: Boolean(d.track_individually),
          status: d.status || 'In Stock',
        })
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [id, isEdit])

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingImage(true)
    setError('')
    try {
      const fd = new FormData()
      fd.append('image', file)
      const res = await apiRequest('/api/inventory/upload-image', {
        method: 'POST',
        body: fd,
      })
      setForm((prev) => ({ ...prev, image_url: res.data.image_url }))
      toast.success('Item image uploaded.')
    } catch (err) {
      setError(err.message || 'Image upload failed.')
    } finally {
      setUploadingImage(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting || !isOnline) return
    setError('')
    setSubmitting(true)
    try {
      const payload = {
        ...form,
        quantity_on_hand: Number(form.quantity_on_hand),
        low_stock_threshold: Number(form.low_stock_threshold),
        purchase_cost: form.purchase_cost === '' ? null : Number(form.purchase_cost),
        purchase_date: form.purchase_date || null,
      }

      if (isEdit) {
        const res = await apiRequest(`/api/inventory/${id}`, { method: 'PUT', body: payload })
        toast.success(`Updated ${res.data.name}.`)
        navigate(`/inventory/${res.data.id}`)
      } else {
        const res = await apiRequest('/api/inventory', { method: 'POST', body: payload })
        toast.success(`Added ${res.data.name} (${res.data.item_code}).`)
        navigate(`/inventory/${res.data.id}`)
      }
    } catch (err) {
      setError(err.message || 'Failed to save item.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <LoadingSpinner label="Loading item details..." />

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <Link
          to={isEdit ? `/inventory/${id}` : '/inventory'}
          className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          aria-label="Go back"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEdit ? 'Edit Inventory Item' : 'Add Inventory Item'}
          </h1>
          <p className="text-sm text-slate-500">
            {isEdit
              ? 'Update item metadata, location, or low-stock threshold. Use Stock Adjustment on the detail page to change quantities.'
              : 'Register a new component, sensor, tool, or consumable in the store.'}
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="item-name" className="block text-sm font-medium text-slate-700">
              Item Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="item-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. DC Geared Motor 12V 300RPM"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="item-category" className="block text-sm font-medium text-slate-700">
              Category <span className="text-rose-600">*</span>
            </label>
            <input
              id="item-category"
              type="text"
              required
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="e.g. Actuators & Motors, Sensors"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="item-code" className="block text-sm font-medium text-slate-700">
              Item ID / Code (optional)
            </label>
            <input
              id="item-code"
              type="text"
              disabled={isEdit}
              value={form.item_code}
              onChange={(e) => setForm({ ...form, item_code: e.target.value })}
              placeholder="Auto-generated if blank (e.g. ITM-0007)"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-100 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="item-unit" className="block text-sm font-medium text-slate-700">
              Unit of Measure <span className="text-rose-600">*</span>
            </label>
            <input
              id="item-unit"
              type="text"
              required
              value={form.unit_of_measure}
              onChange={(e) => setForm({ ...form, unit_of_measure: e.target.value })}
              placeholder="pcs, packs, meters, rolls"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="item-location" className="block text-sm font-medium text-slate-700">
              Storage Location
            </label>
            <input
              id="item-location"
              type="text"
              value={form.storage_location}
              onChange={(e) => setForm({ ...form, storage_location: e.target.value })}
              placeholder="e.g. Rack A1 - Bin 02"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          {!isEdit && (
            <div>
              <label htmlFor="item-qty" className="block text-sm font-medium text-slate-700">
                Initial Quantity On-Hand <span className="text-rose-600">*</span>
              </label>
              <input
                id="item-qty"
                type="number"
                min={0}
                step={1}
                required
                value={form.quantity_on_hand}
                onChange={(e) => setForm({ ...form, quantity_on_hand: e.target.value })}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="item-threshold" className="block text-sm font-medium text-slate-700">
              Low-Stock Threshold <span className="text-rose-600">*</span>
            </label>
            <input
              id="item-threshold"
              type="number"
              min={0}
              step={1}
              required
              value={form.low_stock_threshold}
              onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="item-purchase-date" className="block text-sm font-medium text-slate-700">
              Purchase Date (optional)
            </label>
            <input
              id="item-purchase-date"
              type="date"
              value={form.purchase_date}
              onChange={(e) => setForm({ ...form, purchase_date: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="item-purchase-cost" className="block text-sm font-medium text-slate-700">
              Unit Purchase Cost (optional)
            </label>
            <input
              id="item-purchase-cost"
              type="number"
              min={0}
              step="0.01"
              value={form.purchase_cost}
              onChange={(e) => setForm({ ...form, purchase_cost: e.target.value })}
              placeholder="0.00"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-600 focus:outline-none"
            />
          </div>

          {isEdit && (
            <div>
              <label htmlFor="item-status" className="block text-sm font-medium text-slate-700">
                Item Status
              </label>
              <select
                id="item-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-teal-600 focus:outline-none"
              >
                <option value="In Stock">In Stock</option>
                <option value="Under Repair">Under Repair</option>
                <option value="Lost/Damaged">Lost/Damaged</option>
                <option value="Retired">Retired</option>
              </select>
            </div>
          )}

          <div className="sm:col-span-2">
            <label htmlFor="item-desc" className="block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              id="item-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Item Photo</label>
            <div className="flex flex-wrap items-center gap-4">
              {form.image_url && (
                <img
                  src={form.image_url}
                  alt="Item preview"
                  className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                />
              )}
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-4 h-4" />
                {uploadingImage ? 'Uploading...' : 'Upload Image (JPEG/PNG/WebP)'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleImageUpload}
                  disabled={uploadingImage || !isOnline}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="sm:col-span-2 pt-2 border-t border-slate-200">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.track_individually}
                disabled={isEdit && form.track_individually}
                onChange={(e) => setForm({ ...form, track_individually: e.target.checked })}
                className="mt-1 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <div>
                <span className="text-sm font-medium text-slate-900">Track Individually (Physical Unit Serials & QR Codes)</span>
                <p className="text-xs text-slate-500 mt-0.5">
                  Creates one trackable unit record with a unique ID and QR code for each physical item.
                </p>
              </div>
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
          <Link
            to={isEdit ? `/inventory/${id}` : '/inventory'}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting || !isOnline}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Item'}
          </button>
        </div>
      </form>
    </div>
  )
}
