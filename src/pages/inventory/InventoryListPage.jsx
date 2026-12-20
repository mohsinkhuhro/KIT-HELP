import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Plus,
  SlidersHorizontal,
  Cpu,
  Cog,
  Radio,
  MapPin,
  Search,
  Download,
  Upload,
  AlertTriangle,
  Package,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
} from 'lucide-react'
import { apiRequest } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useNetwork } from '../../context/NetworkContext'
import { useToast } from '../../context/ToastContext'
import { readOfflineData, saveOfflineData } from '../../utils/offlineCache'
import { canExportCsv, hasStaffAccess } from '../../utils/formatters'
import { StatusBadge } from '../../components/common/StatusBadge'
import { EmptyState, ErrorState, LoadingSpinner } from '../../components/common/EmptyState'
import { Modal } from '../../components/common/Modal'

const categoryIcons = new Map([['Controllers', Cpu], ['Sensors', Radio], ['Actuators & Motors', Cog]])

export function InventoryListPage() {
  const { user } = useAuth()
  const { isOnline, reconnectCount, refreshLastUpdated } = useNetwork()
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const [expanded, setExpanded] = useState(false)

  const staff = hasStaffAccess(user)
  const exportAllowed = canExportCsv(user)

  const [search, setSearch] = useState(searchParams.get('search') || '')
  const [category, setCategory] = useState(searchParams.get('category') || '')
  const [status, setStatus] = useState(searchParams.get('status') || '')
  const [locationFilter, setLocationFilter] = useState(searchParams.get('location') || '')
  const [projectFilter, setProjectFilter] = useState(searchParams.get('projectId') || '')
  const [lowStockOnly, setLowStockOnly] = useState(searchParams.get('lowStock') === 'true')
  const [includeArchived, setIncludeArchived] = useState(false)
  const [sort, setSort] = useState('name_asc')
  const [page, setPage] = useState(1)

  const [data, setData] = useState(null)
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // CSV Import Modal state
  const [importOpen, setImportOpen] = useState(false)
  const [csvText, setCsvText] = useState('')
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState(null)

  const fetchInventory = async () => {
    setLoading(true)
    setError('')
    try {
      if (!navigator.onLine) {
        const cached = readOfflineData(user?.id, 'inventory')
        if (cached?.data) {
          let filtered = [...cached.data.items]
          if (search.trim()) {
            const q = search.trim().toLowerCase()
            filtered = filtered.filter(
              (i) =>
                i.name.toLowerCase().includes(q) ||
                i.item_code.toLowerCase().includes(q) ||
                i.category.toLowerCase().includes(q)
            )
          }
          if (category) filtered = filtered.filter((i) => i.category === category)
          if (status) filtered = filtered.filter((i) => i.status === status)
          if (lowStockOnly) filtered = filtered.filter((i) => i.is_low_stock)
          setData({ ...cached.data, items: filtered, total: filtered.length })
          setLoading(false)
          return
        }
        throw new Error('Offline and no cached inventory data available.')
      }

      const qs = new URLSearchParams({
        page: String(page),
        limit: '20',
        sort,
      })
      if (search.trim()) qs.set('search', search.trim())
      if (category) qs.set('category', category)
      if (status) qs.set('status', status)
      if (locationFilter) qs.set('location', locationFilter)
      if (projectFilter) qs.set('projectId', projectFilter)
      if (lowStockOnly) qs.set('lowStockOnly', 'true')
      if (includeArchived && staff) qs.set('includeArchived', 'true')

      const res = await apiRequest(`/api/inventory?${qs.toString()}`)
      setData(res.data)
      if (!search && !category && !status && !locationFilter && !projectFilter && !lowStockOnly && page === 1 && !includeArchived && user?.id && localStorage.getItem('lob_last_user_id') === String(user.id)) {
        saveOfflineData(user.id, 'inventory', res.data)
        refreshLastUpdated(user.id)
      }
    } catch (err) {
      const cached = readOfflineData(user?.id, 'inventory')
      if (cached?.data && err.isNetworkError) {
        setData(cached.data)
      } else {
        setError(err.message || 'Failed to load inventory.')
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchInventory()
  }, [page, category, status, locationFilter, projectFilter, lowStockOnly, includeArchived, sort, reconnectCount])

  useEffect(() => {
    if (!navigator.onLine) return
    apiRequest('/api/projects?status=All')
      .then((res) => setProjects(res.data || []))
      .catch(() => {})
  }, [reconnectCount])

  const handleSearchSubmit = (e) => {
    e.preventDefault()
    if (page === 1) fetchInventory()
    else setPage(1)
  }

  const handleExportCsv = async () => {
    if (!isOnline) {
      toast.error('Reconnect to export CSV files.')
      return
    }
    try {
      const qs = new URLSearchParams()
      if (search.trim()) qs.set('search', search.trim())
      if (category) qs.set('category', category)
      if (status) qs.set('status', status)
      const response = await apiRequest(`/api/inventory/export?${qs.toString()}`, { rawResponse: true })
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'learnobots-inventory-export.csv'
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Inventory CSV downloaded.')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleCsvFileUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setCsvText(String(reader.result || ''))
      setImportResult(null)
    }
    reader.readAsText(file)
  }

  const handleImportSubmit = async (e) => {
    e.preventDefault()
    if (importing || !csvText.trim()) return
    setImporting(true)
    setImportResult(null)
    try {
      const res = await apiRequest('/api/inventory/import', {
        method: 'POST',
        body: { csv: csvText },
      })
      setImportResult(res.data)
      toast.success(`Imported ${res.data.imported_count} item(s) successfully.`)
      fetchInventory()
    } catch (err) {
      if (err.details?.errors) {
        setImportResult(err.details)
      } else {
        toast.error(err.message)
      }
    } finally {
      setImporting(false)
    }
  }

  const activeFilters = [category, status, locationFilter, projectFilter, lowStockOnly, includeArchived, sort !== 'name_asc'].filter(Boolean).length
  const items = data?.items || []
  const total = data?.total || 0
  const totalPages = Math.max(1, Math.ceil(total / 20))

  return (
    <div className="inventory space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Inventory</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {total} item types
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {exportAllowed && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!isOnline}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          )}
          {staff && (
            <>
              <button
                type="button"
                onClick={() => {
                  setImportOpen(true)
                  setImportResult(null)
                }}
                disabled={!isOnline}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                Import CSV
              </button>
              <Link
                to="/inventory/new"
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 ${
                  !isOnline ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <Plus className="w-4 h-4" />
                Add Item
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, ID or category"
              aria-label="Search inventory"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 shrink-0"
          >
            Search
          </button>
        </form>
        <button className="md:hidden flex items-center gap-2 text-sm text-teal-700 font-bold w-full" aria-expanded={expanded} aria-controls="inventory-filters" onClick={() => setExpanded(!expanded)}>
          <SlidersHorizontal size={16} /> Filters &amp; sort {activeFilters > 0 && '(' + activeFilters + ')'}
          <span className="ml-auto">{expanded ? 'Hide' : 'Show'}</span>
        </button>

        <div id="inventory-filters" className={expanded ? 'block' : 'hidden md:block'}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                setPage(1)
              }}
              aria-label="Filter by category"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-teal-600 focus:outline-none"
            >
              <option value="">All Categories</option>
              {(data?.categories || []).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value)
                setPage(1)
              }}
              aria-label="Filter by status"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-teal-600 focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="In Stock">In Stock</option>
              <option value="Checked Out">Checked Out</option>
              <option value="In Project">In Project</option>
              <option value="Under Repair">Under Repair</option>
              <option value="Lost/Damaged">Lost/Damaged</option>
              <option value="Retired">Retired</option>
            </select>

            <select
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value)
                setPage(1)
              }}
              aria-label="Filter by location"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-teal-600 focus:outline-none"
            >
              <option value="">All Locations</option>
              {(data?.locations || []).map((loc) => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>

            <select
              value={projectFilter}
              onChange={(e) => {
                setProjectFilter(e.target.value)
                setPage(1)
              }}
              aria-label="Filter by project"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-teal-600 focus:outline-none"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort items"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-teal-600 focus:outline-none"
            >
              <option value="name_asc">Name (A–Z)</option>
              <option value="name_desc">Name (Z–A)</option>
              <option value="code_asc">Item ID</option>
              <option value="qty_desc">Highest Stock</option>
              <option value="qty_asc">Lowest Stock</option>
              <option value="updated_desc">Recently Updated</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-3 text-xs text-slate-600">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => {
                  setLowStockOnly(e.target.checked)
                  setPage(1)
                }}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Low-stock items only</span>
            </label>
            {staff && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => {
                    setIncludeArchived(e.target.checked)
                    setPage(1)
                  }}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>Include archived items</span>
              </label>
            )}
          </div>
        </div>
      </div>

      {/* Results */}
      {loading && !data ? (
        <LoadingSpinner label="Loading inventory..." />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={fetchInventory} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No matching inventory items"
          description="Try clearing a filter or search term, or add a new item to the store."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100">
            {items.map(item => {
              const Icon = categoryIcons.get(item.category) || Package
              return (
                <Link key={item.id} to={`/inventory/${item.id}`} className="stock-row">
                  {item.image_url ? <img src={item.image_url} alt="" /> : <span><Icon size={21} /></span>}
                  <div className="min-w-0">
                    <h2>{item.name}</h2>
                    <p>{item.item_code} · {item.category}</p>
                    {item.storage_location && <p><MapPin size={12} className="inline" /> {item.storage_location}</p>}
                    <p>{item.quantity_on_hand} on hand · {item.allocated_quantity} allocated</p>
                  </div>
                  <div className="text-right text-xs">
                    <b className={item.is_low_stock ? 'text-rose-700' : 'text-emerald-700'}>{item.available_quantity}</b>
                    <p>{item.is_low_stock ? 'Low stock' : 'Available'}</p>
                    <StatusBadge value={item.is_archived ? 'Retired' : item.status} />
                  </div>
                </Link>
              )
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Item</th>
                  <th className="py-3 px-4 hidden md:table-cell">Category</th>
                  <th className="py-3 px-4 hidden lg:table-cell">Location</th>
                  <th className="py-3 px-4 text-right">On-Hand</th>
                  <th className="py-3 px-4 text-right">Allocated</th>
                  <th className="py-3 px-4 text-right">Available</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className={`hover:bg-slate-50/80 transition-colors ${
                      item.is_low_stock ? 'bg-rose-50/40' : ''
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                            <Package className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <Link
                            to={`/inventory/${item.id}`}
                            className="font-semibold text-slate-900 hover:text-teal-700 block truncate"
                          >
                            {item.name}
                          </Link>
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono">{item.item_code}</span>
                            {item.track_individually && (
                              <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 text-[10px] font-medium">
                                Unit-Tracked
                              </span>
                            )}
                            {item.is_low_stock && (
                              <span className="inline-flex items-center gap-0.5 text-rose-700 font-medium">
                                <AlertTriangle className="w-3 h-3" /> Low Stock
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 hidden md:table-cell">{item.category}</td>
                    <td className="py-3 px-4 text-slate-600 hidden lg:table-cell">{item.storage_location || '—'}</td>
                    <td className="py-3 px-4 text-right font-medium text-slate-900 tabular-nums">
                      {item.quantity_on_hand} <span className="text-xs text-slate-400">{item.unit_of_measure}</span>
                    </td>
                    <td className="py-3 px-4 text-right text-slate-600 tabular-nums">{item.allocated_quantity}</td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums">
                      <span className={item.is_low_stock ? 'text-rose-700' : 'text-emerald-700'}>
                        {item.available_quantity}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={item.is_archived ? 'Retired' : item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              Showing page {page} of {totalPages} ({total} total item{total === 1 ? '' : 's'})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Inventory from CSV"
        subtitle="Required columns: name, category, quantity_on_hand. Optional: item_code, unit_of_measure, storage_location, low_stock_threshold, purchase_date, purchase_cost, track_individually."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleImportSubmit} className="space-y-4">
          <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-teal-700" />
              <span>Upload a .csv file or paste CSV rows below. Invalid batches roll back cleanly.</span>
            </div>
            <label className="cursor-pointer font-medium text-teal-700 hover:text-teal-800 shrink-0">
              Choose CSV
              <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="hidden" />
            </label>
          </div>

          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={'name,category,quantity_on_hand,low_stock_threshold,storage_location\nESP32 DevKit V1,Controllers,12,4,Rack B1'}
            className="w-full rounded-lg border border-slate-300 p-3 text-xs font-mono focus:border-teal-600 focus:outline-none"
          />

          {importResult && (
            <div
              className={`rounded-lg border p-3 text-xs ${
                importResult.imported
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {importResult.imported ? (
                <p className="font-semibold">
                  Imported {importResult.imported_count} of {importResult.total_rows} row(s) successfully.
                </p>
              ) : (
                <div>
                  <p className="font-semibold mb-1">
                    Import aborted: {importResult.error_count} row(s) contain validation errors. No partial changes were saved.
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 max-h-32 overflow-y-auto">
                    {importResult.errors?.map((errItem) => (
                      <li key={errItem.row}>
                        Row {errItem.row}: {errItem.errors.join('; ')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="px-3.5 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={importing || !csvText.trim() || !isOnline}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {importing ? 'Validating & Importing...' : 'Run Import'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
