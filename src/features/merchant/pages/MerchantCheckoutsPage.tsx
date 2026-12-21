import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Plus,
  Search,
  Copy,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Trash2,
  Loader2,
} from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { merchantApi } from '../services/merchantApi'
import type { Checkout } from '../types'

function formatNaira(amount: number): string {
  return `₦${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getStatusMeta(status: string): { label: string; text: string; dot: string } {
  switch (status) {
    case 'completed': return { label: 'Completed', text: 'text-green-700', dot: 'bg-green-600' }
    case 'pending': return { label: 'Pending', text: 'text-amber-700', dot: 'bg-amber-500' }
    case 'failed': return { label: 'Failed', text: 'text-red-600', dot: 'bg-red-500' }
    case 'expired': return { label: 'Expired', text: 'text-gray-500', dot: 'bg-gray-300' }
    default: return {
      label: status ? status.charAt(0).toUpperCase() + status.slice(1) : '—',
      text: 'text-gray-500',
      dot: 'bg-gray-300',
    }
  }
}

export default function MerchantCheckoutsPage() {
  const { account } = useAuth()
  const [checkouts, setCheckouts] = useState<Checkout[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed' | 'failed'>('all')
  const [deleteTarget, setDeleteTarget] = useState<Checkout | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const confirmDelete = async () => {
    if (!account?.token || !deleteTarget) return
    setDeleting(true)
    setActionError(null)
    try {
      await merchantApi.deleteCheckout(account.token, deleteTarget.id)
      setCheckouts((prev) => prev.filter((c) => c.id !== deleteTarget.id))
      setDeleteTarget(null)
    } catch (e: any) {
      setActionError(e?.message || 'Failed to delete checkout')
    } finally {
      setDeleting(false)
    }
  }

  const loadCheckouts = async () => {
    if (!account?.token) return
    setLoading(true)
    try {
      const data = await merchantApi.getCheckouts(account.token)
      setCheckouts(data)
    } catch (e) {
      console.error('[MerchantCheckouts] Failed to load:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadCheckouts() }, [account?.token])

  const filteredCheckouts = checkouts.filter(chk => {
    const matchesSearch = chk.reference.toLowerCase().includes(search.toLowerCase()) ||
      chk.customerEmail?.toLowerCase().includes(search.toLowerCase()) ||
      chk.customerName?.toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all' || chk.status === statusFilter
    return matchesSearch && matchesStatus
  })

  const copyUrl = async (url: string) => {
    await navigator.clipboard.writeText(url)
  }

  const thClass = 'px-4 sm:px-5 py-3 text-left text-[11px] font-medium text-gray-400 uppercase tracking-wider whitespace-nowrap'

  return (
    <div className="space-y-6 px-4 md:px-6 py-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-black">Checkouts</h1>
          <p className="text-gray-500 mt-1">Solana Pay checkouts — customers pay USDC on Solana straight to your wallet</p>
        </div>
        <Link
          to="/merchant/checkouts/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700 transition-colors"
        >
          <Plus size={18} strokeWidth={2} />
          Create Checkout
        </Link>
      </div>

      {/* Search & Filter */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search by reference, customer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-200 focus:ring-2 focus:ring-black/10 focus:border-black outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-4 py-2.5 rounded-lg border border-gray-200 focus:ring-2 focus:ring-black/10 focus:border-black outline-none bg-white min-w-[150px]"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="hidden md:block overflow-x-auto" aria-busy="true" aria-label="Loading checkouts">
            <table className="w-full">
              <thead className="border-b border-gray-100">
                <tr>
                  <th className={thClass}>Transaction</th>
                  <th className={thClass}>Amount</th>
                  <th className={`${thClass} hidden lg:table-cell`}>Customer</th>
                  <th className={thClass}>Status</th>
                  <th className={`${thClass} hidden md:table-cell`}>Created</th>
                  <th className="px-4 sm:px-5 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 sm:px-5 py-4"><div className="h-4 w-36 bg-gray-100" /><div className="mt-2 h-3 w-16 bg-gray-100" /></td>
                    <td className="px-4 sm:px-5 py-4"><div className="h-4 w-20 bg-gray-100" /><div className="mt-2 h-3 w-14 bg-gray-100" /></td>
                    <td className="hidden lg:table-cell px-4 sm:px-5 py-4"><div className="h-4 w-28 bg-gray-100" /></td>
                    <td className="px-4 sm:px-5 py-4"><div className="h-3 w-16 bg-gray-100" /></td>
                    <td className="hidden md:table-cell px-4 sm:px-5 py-4"><div className="h-4 w-28 bg-gray-100" /></td>
                    <td className="px-4 sm:px-5 py-4"><div className="ml-auto h-4 w-24 bg-gray-100" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : filteredCheckouts.length === 0 ? (
          <div className="p-12 text-center">
            <CreditCard size={48} strokeWidth={1.5} className="mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-600 mb-1">No checkouts yet</h3>
            <p className="text-gray-400 mb-4">Create your first checkout to start accepting payments</p>
            <Link
              to="/merchant/checkouts/new"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700"
            >
              <Plus size={18} strokeWidth={2} />
              Create Checkout
            </Link>
          </div>
        ) : (
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-gray-100">
                <tr>
                  <th className={thClass}>Transaction</th>
                  <th className={thClass}>Amount</th>
                  <th className={`${thClass} hidden lg:table-cell`}>Customer</th>
                  <th className={thClass}>Status</th>
                  <th className={`${thClass} hidden md:table-cell`}>Created</th>
                  <th className="px-4 sm:px-5 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredCheckouts.map((chk) => {
                  const checkoutLink = `${window.location.origin}/checkout/${chk.reference}`
                  const status = getStatusMeta(chk.status)
                  return (
                    <tr key={chk.id} className="group transition-colors hover:bg-gray-50/70">
                      <td className="px-4 sm:px-5 py-4">
                        <p className="font-mono text-[13px] text-gray-900 whitespace-nowrap">{chk.reference}</p>
                        <p className="mt-0.5 text-[11px] text-gray-400">Checkout</p>
                      </td>
                      <td className="px-4 sm:px-5 py-4 whitespace-nowrap">
                        <p className="text-sm font-medium text-gray-900 tabular-nums">{formatNaira(chk.amount)}</p>
                        <p className="mt-0.5 text-xs text-gray-400 tabular-nums">${Number(chk.usdValue || 0).toFixed(2)} USDC</p>
                      </td>
                      <td className="hidden lg:table-cell px-4 sm:px-5 py-4">
                        <p className="max-w-[220px] truncate text-sm text-gray-700">
                          {chk.customerName || chk.customerEmail || '—'}
                        </p>
                        {chk.customerEmail && chk.customerName && (
                          <p className="mt-0.5 max-w-[220px] truncate text-xs text-gray-400">{chk.customerEmail}</p>
                        )}
                      </td>
                      <td className="px-4 sm:px-5 py-4 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${status.text}`}>
                          <span className={`h-1.5 w-1.5 ${status.dot}`} />
                          {status.label}
                        </span>
                      </td>
                      <td className="hidden md:table-cell px-4 sm:px-5 py-4 text-sm text-gray-500 whitespace-nowrap">
                        {formatDate(chk.createdAt)}
                      </td>
                      <td className="px-4 sm:px-5 py-4">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            onClick={() => copyUrl(checkoutLink)}
                            className="flex h-8 w-8 items-center justify-center text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900"
                            title="Copy checkout link"
                          >
                            <Copy size={15} strokeWidth={2} />
                          </button>
                          <a
                            href={checkoutLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex h-8 w-8 items-center justify-center text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900"
                            title="Open checkout page"
                          >
                            <ExternalLink size={15} strokeWidth={2} />
                          </a>
                          <Link
                            to={`/merchant/checkouts/${chk.id}`}
                            className="flex h-8 w-8 items-center justify-center text-gray-300 transition-colors group-hover:text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                            title="View details"
                          >
                            <ChevronRight size={16} strokeWidth={2} />
                          </Link>
                          <button
                            onClick={() => {
                              setActionError(null)
                              setDeleteTarget(chk)
                            }}
                            className="flex h-8 w-8 items-center justify-center text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"
                            title="Delete checkout"
                            aria-label={`Delete checkout ${chk.reference}`}
                          >
                            <Trash2 size={15} strokeWidth={2} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Mobile cards */}
        <div className="md:hidden divide-y divide-gray-50">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="px-4 py-4 animate-pulse">
                <div className="flex items-center justify-between gap-3">
                  <div className="h-4 w-32 bg-gray-100" />
                  <div className="h-3 w-16 bg-gray-100" />
                </div>
                <div className="mt-2.5 h-3 w-20 bg-gray-100" />
                <div className="mt-3 flex items-center justify-between">
                  <div className="h-4 w-24 bg-gray-100" />
                  <div className="h-3 w-20 bg-gray-100" />
                </div>
              </div>
            ))
          ) : filteredCheckouts.length === 0 ? null : (
            filteredCheckouts.map((chk) => {
              const status = getStatusMeta(chk.status)
              const checkoutLink = `${window.location.origin}/checkout/${chk.reference}`
              return (
                <div key={chk.id} className="px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[13px] text-gray-900">{chk.reference}</p>
                      <p className="mt-0.5 text-[11px] text-gray-400">Checkout</p>
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${status.text}`}>
                      <span className={`h-1.5 w-1.5 ${status.dot}`} />
                      {status.label}
                    </span>
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-gray-900 tabular-nums">{formatNaira(chk.amount)}</p>
                      <p className="mt-0.5 text-xs text-gray-400 tabular-nums">${Number(chk.usdValue || 0).toFixed(2)} USDC</p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[11px] text-gray-400">{formatDate(chk.createdAt)}</p>
                      {(chk.customerName || chk.customerEmail) && (
                        <p className="mt-0.5 truncate text-xs text-gray-500">{chk.customerName || chk.customerEmail}</p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-end gap-1 border-t border-gray-50 pt-3">
                    <button
                      onClick={() => copyUrl(checkoutLink)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-900"
                      title="Copy checkout link"
                    >
                      <Copy size={15} strokeWidth={2} />
                    </button>
                    <a
                      href={checkoutLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-900"
                      title="Open checkout page"
                    >
                      <ExternalLink size={15} strokeWidth={2} />
                    </a>
                    <Link
                      to={`/merchant/checkouts/${chk.id}`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-green-800 hover:bg-green-50"
                    >
                      View <ChevronRight size={14} strokeWidth={2} />
                    </Link>
                    <button
                      onClick={() => {
                        setActionError(null)
                        setDeleteTarget(chk)
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"
                      title="Delete checkout"
                      aria-label={`Delete checkout ${chk.reference}`}
                    >
                      <Trash2 size={15} strokeWidth={2} />
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => { if (!deleting) setDeleteTarget(null) }}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                <Trash2 size={18} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <p className="text-base font-semibold text-black">Delete checkout?</p>
                <p className="mt-1 text-sm text-gray-500">
                  This permanently removes{' '}
                  <code className="font-mono text-xs text-gray-700">{deleteTarget.reference}</code>. Its payment link will stop working.
                </p>
              </div>
            </div>
            {actionError && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{actionError}</p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="h-10 rounded-xl border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                className="h-10 rounded-xl bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 inline-flex items-center gap-2"
              >
                {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} strokeWidth={2} />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}