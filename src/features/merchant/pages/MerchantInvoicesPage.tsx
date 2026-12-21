import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Plus,
  Search,
  Copy,
  ChevronRight,
  QrCode,
  Link2,
  ExternalLink,
  Check,
  Trash2,
  Loader2,
} from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { merchantApi } from '../services/merchantApi'
import type { Invoice } from '../types'

function formatNaira(amount: number): string {
  return `₦${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
}

function formatUsdc(amount: number): string {
  return `${Number(amount).toFixed(2)} USDC`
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

export default function MerchantInvoicesPage() {
  const { account } = useAuth()
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed' | 'failed'>('all')
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const confirmDelete = async () => {
    if (!account?.token || !deleteTarget) return
    setDeleting(true)
    setActionError(null)
    try {
      await merchantApi.deleteInvoice(account.token, deleteTarget.id)
      setInvoices((prev) => prev.filter((i) => i.id !== deleteTarget.id))
      setDeleteTarget(null)
    } catch (e: any) {
      setActionError(e?.message || 'Failed to delete invoice')
    } finally {
      setDeleting(false)
    }
  }

  const loadInvoices = async () => {
    if (!account?.token) return
    setLoading(true)
    try {
      const data = await merchantApi.getInvoices(account.token)
      setInvoices(data)
    } catch (e) {
      console.error('[MerchantInvoices] Failed to load:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadInvoices() }, [account?.token])

  const filteredInvoices = invoices.filter(inv => {
    const matchesSearch = inv.reference.toLowerCase().includes(search.toLowerCase()) ||
      inv.customerEmail?.toLowerCase().includes(search.toLowerCase()) ||
      inv.customerName?.toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all' || inv.status === statusFilter
    return matchesSearch && matchesStatus
  })

  const copyAddress = async (address: string) => {
    await navigator.clipboard.writeText(address)
  }

  const [copiedRef, setCopiedRef] = useState<string | null>(null)
  const invoiceUrl = (inv: Invoice) => `${window.location.origin}/invoice/${inv.reference}`
  const copyInvoiceLink = async (inv: Invoice) => {
    await navigator.clipboard.writeText(invoiceUrl(inv))
    setCopiedRef(inv.reference)
    window.setTimeout(() => setCopiedRef((r) => (r === inv.reference ? null : r)), 2000)
  }

  const thClass = 'px-4 sm:px-5 py-3 text-left text-[11px] font-medium text-gray-400 uppercase tracking-wider whitespace-nowrap'

  return (
    <div className="space-y-6 px-4 md:px-6 py-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-black">Invoices</h1>
          <p className="text-gray-500 mt-1">Customers pay by USDC or bank transfer — share the invoice page link to get paid</p>
        </div>
        <Link
          to="/merchant/invoices/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700 transition-colors"
        >
          <Plus size={18} strokeWidth={2} />
          Create Invoice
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
          <div className="hidden md:block overflow-x-auto" aria-busy="true" aria-label="Loading invoices">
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
                    <td className="px-4 sm:px-5 py-4"><div className="h-4 w-36 bg-gray-100" /><div className="mt-2 h-3 w-20 bg-gray-100" /></td>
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
        ) : filteredInvoices.length === 0 ? (
          <div className="p-12 text-center">
            <QrCode size={48} strokeWidth={1.5} className="mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-600 mb-1">No invoices yet</h3>
            <p className="text-gray-400 mb-4">Create your first invoice to start accepting USDC payments</p>
            <Link
              to="/merchant/invoices/new"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700"
            >
              <Plus size={18} strokeWidth={2} />
              Create Invoice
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
                {filteredInvoices.map((inv) => {
                  const status = getStatusMeta(inv.status)
                  const isNgn = inv.paymentMethod === 'ngn'
                  const copyValue = isNgn ? inv.vaAccountNumber : inv.address
                  return (
                    <tr key={inv.id} className="group transition-colors hover:bg-gray-50/70">
                      <td className="px-4 sm:px-5 py-4">
                        <p className="font-mono text-[13px] text-gray-900 whitespace-nowrap">{inv.reference}</p>
                        <p className="mt-0.5 text-[11px] text-gray-400">
                          Invoice · {isNgn ? 'Bank transfer' : 'USDC'}
                        </p>
                      </td>
                      <td className="px-4 sm:px-5 py-4 whitespace-nowrap">
                        <p className="text-sm font-medium text-gray-900 tabular-nums">
                          {formatNaira(inv.nairaValue ?? inv.amount)}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-400 tabular-nums">
                          {isNgn ? 'Bank transfer' : formatUsdc(inv.usdValue ?? inv.amount)}
                        </p>
                      </td>
                      <td className="hidden lg:table-cell px-4 sm:px-5 py-4">
                        <p className="max-w-[220px] truncate text-sm text-gray-700">
                          {inv.customerName || inv.customerEmail || '—'}
                        </p>
                        {inv.customerEmail && inv.customerName && (
                          <p className="mt-0.5 max-w-[220px] truncate text-xs text-gray-400">{inv.customerEmail}</p>
                        )}
                      </td>
                      <td className="px-4 sm:px-5 py-4 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${status.text}`}>
                          <span className={`h-1.5 w-1.5 ${status.dot}`} />
                          {status.label}
                        </span>
                      </td>
                      <td className="hidden md:table-cell px-4 sm:px-5 py-4 text-sm text-gray-500 whitespace-nowrap">
                        {formatDate(inv.createdAt)}
                      </td>
                      <td className="px-4 sm:px-5 py-4">
                        <div className="flex items-center justify-end gap-0.5">
                          {inv.status === 'pending' && copyValue && (
                            <button
                              onClick={() => copyAddress(copyValue)}
                              className="hidden h-8 w-8 items-center justify-center text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900 sm:flex"
                              title={isNgn ? 'Copy account number' : 'Copy wallet address'}
                            >
                              <Copy size={15} strokeWidth={2} />
                            </button>
                          )}
                          <button
                            onClick={() => copyInvoiceLink(inv)}
                            className="flex h-8 w-8 items-center justify-center text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900"
                            title="Copy invoice page link"
                          >
                            {copiedRef === inv.reference ? (
                              <Check size={15} strokeWidth={2} className="text-green-600" />
                            ) : (
                              <Link2 size={15} strokeWidth={2} />
                            )}
                          </button>
                          <a
                            href={invoiceUrl(inv)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex h-8 w-8 items-center justify-center text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900"
                            title="Open invoice page"
                          >
                            <ExternalLink size={15} strokeWidth={2} />
                          </a>
                          <Link
                            to={`/merchant/invoices/${inv.id}`}
                            className="flex h-8 w-8 items-center justify-center text-gray-300 transition-colors group-hover:text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                            title="View details"
                          >
                            <ChevronRight size={16} strokeWidth={2} />
                          </Link>
                          <button
                            onClick={() => {
                              setActionError(null)
                              setDeleteTarget(inv)
                            }}
                            className="flex h-8 w-8 items-center justify-center text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"
                            title="Delete invoice"
                            aria-label={`Delete invoice ${inv.reference}`}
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
          ) : filteredInvoices.length === 0 ? null : (
            filteredInvoices.map((inv) => {
              const status = getStatusMeta(inv.status)
              const isNgn = inv.paymentMethod === 'ngn'
              const copyValue = isNgn ? inv.vaAccountNumber : inv.address
              return (
                <div key={inv.id} className="px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[13px] text-gray-900">{inv.reference}</p>
                      <p className="mt-0.5 text-[11px] text-gray-400">
                        Invoice · {isNgn ? 'Bank transfer' : 'USDC'}
                      </p>
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${status.text}`}>
                      <span className={`h-1.5 w-1.5 ${status.dot}`} />
                      {status.label}
                    </span>
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-gray-900 tabular-nums">
                        {formatNaira(inv.nairaValue ?? inv.amount)}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-400 tabular-nums">
                        {isNgn ? 'Bank transfer' : formatUsdc(inv.usdValue ?? inv.amount)}
                      </p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[11px] text-gray-400">{formatDate(inv.createdAt)}</p>
                      {(inv.customerName || inv.customerEmail) && (
                        <p className="mt-0.5 truncate text-xs text-gray-500">{inv.customerName || inv.customerEmail}</p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-end gap-1 border-t border-gray-50 pt-3">
                    {inv.status === 'pending' && copyValue && (
                      <button
                        onClick={() => copyAddress(copyValue)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-900"
                        title={isNgn ? 'Copy account number' : 'Copy wallet address'}
                      >
                        <Copy size={15} strokeWidth={2} />
                      </button>
                    )}
                    <button
                      onClick={() => copyInvoiceLink(inv)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-900"
                      title="Copy invoice page link"
                    >
                      {copiedRef === inv.reference ? (
                        <Check size={15} strokeWidth={2} className="text-green-600" />
                      ) : (
                        <Link2 size={15} strokeWidth={2} />
                      )}
                    </button>
                    <a
                      href={invoiceUrl(inv)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-900"
                      title="Open invoice page"
                    >
                      <ExternalLink size={15} strokeWidth={2} />
                    </a>
                    <Link
                      to={`/merchant/invoices/${inv.id}`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-green-800 hover:bg-green-50"
                    >
                      View <ChevronRight size={14} strokeWidth={2} />
                    </Link>
                    <button
                      onClick={() => {
                        setActionError(null)
                        setDeleteTarget(inv)
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"
                      title="Delete invoice"
                      aria-label={`Delete invoice ${inv.reference}`}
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
                <p className="text-base font-semibold text-black">Delete invoice?</p>
                <p className="mt-1 text-sm text-gray-500">
                  This permanently removes{' '}
                  <code className="font-mono text-xs text-gray-700">{deleteTarget.reference}</code>. Its payment page link will stop working.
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