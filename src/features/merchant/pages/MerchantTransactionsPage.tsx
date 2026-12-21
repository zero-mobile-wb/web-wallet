import { useState, useEffect } from 'react'
import {
  Search,
  ChevronRight,
  ExternalLink,
  CreditCard,
  FileText,
  Copy,
} from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { merchantApi } from '../services/merchantApi'
import type { Invoice, Checkout } from '../types'

type MerchantTransaction = Invoice | Checkout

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

export default function MerchantTransactionsPage() {
  const { account } = useAuth()
  const [transactions, setTransactions] = useState<MerchantTransaction[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed' | 'failed'>('all')
  const [typeFilter, setTypeFilter] = useState<'all' | 'invoice' | 'checkout'>('all')

  const loadTransactions = async () => {
    if (!account?.token) return
    setLoading(true)
    try {
      const data = await merchantApi.getTransactions(account.token)
      setTransactions(data)
    } catch (e) {
      console.error('[MerchantTransactions] Failed to load:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadTransactions() }, [account?.token])

  const filteredTransactions = transactions.filter(tx => {
    const isInvoice = tx.type ? tx.type === 'invoice' : tx.reference.startsWith('inv_')
    const type = isInvoice ? 'invoice' : 'checkout'
    const matchesSearch = tx.reference.toLowerCase().includes(search.toLowerCase()) ||
      tx.customerEmail?.toLowerCase().includes(search.toLowerCase()) ||
      tx.customerName?.toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all' || tx.status === statusFilter
    const matchesType = typeFilter === 'all' || type === typeFilter
    return matchesSearch && matchesStatus && matchesType
  })

  const copyText = async (text: string) => {
    await navigator.clipboard.writeText(text)
  }

  const thClass = 'px-4 sm:px-5 py-3 text-left text-[11px] font-medium text-gray-400 uppercase tracking-wider whitespace-nowrap'

  return (
    <div className="space-y-6 px-4 md:px-6 py-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-black">All Transactions</h1>
          <p className="text-gray-500 mt-1">Unified view of invoices and checkouts</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <a
            href="/merchant/invoices/new"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700"
          >
            <FileText size={18} strokeWidth={2} />
            New Invoice
          </a>
          <a
            href="/merchant/checkouts/new"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700"
          >
            <CreditCard size={18} strokeWidth={2} />
            New Checkout
          </a>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search by reference, customer, amount..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-200 focus:ring-2 focus:ring-black/10 focus:border-black outline-none"
          />
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-4 py-2.5 rounded-lg border border-gray-200 focus:ring-2 focus:ring-black/10 focus:border-black outline-none bg-white w-full sm:w-auto sm:min-w-[150px]"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            className="px-4 py-2.5 rounded-lg border border-gray-200 focus:ring-2 focus:ring-black/10 focus:border-black outline-none bg-white w-full sm:w-auto sm:min-w-[150px]"
          >
            <option value="all">All Types</option>
            <option value="invoice">Invoices</option>
            <option value="checkout">Checkouts</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="hidden md:block overflow-x-auto" aria-busy="true" aria-label="Loading transactions">
            <table className="w-full">
              <thead className="border-b border-gray-100">
                <tr>
                  <th className={thClass}>Transaction</th>
                  <th className={`${thClass} hidden lg:table-cell`}>Customer</th>
                  <th className={thClass}>Amount</th>
                  <th className={thClass}>Status</th>
                  <th className={`${thClass} hidden md:table-cell`}>Created</th>
                  <th className="px-4 sm:px-5 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 sm:px-5 py-4"><div className="h-4 w-36 bg-gray-100" /><div className="mt-2 h-3 w-16 bg-gray-100" /></td>
                    <td className="hidden lg:table-cell px-4 sm:px-5 py-4"><div className="h-4 w-28 bg-gray-100" /></td>
                    <td className="px-4 sm:px-5 py-4"><div className="h-4 w-20 bg-gray-100" /><div className="mt-2 h-3 w-14 bg-gray-100" /></td>
                    <td className="px-4 sm:px-5 py-4"><div className="h-3 w-16 bg-gray-100" /></td>
                    <td className="hidden md:table-cell px-4 sm:px-5 py-4"><div className="h-4 w-28 bg-gray-100" /></td>
                    <td className="px-4 sm:px-5 py-4"><div className="ml-auto h-4 w-16 bg-gray-100" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="p-12 text-center">
            <FileText size={48} strokeWidth={1.5} className="mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-600 mb-1">No transactions yet</h3>
            <p className="text-gray-400 mb-4">Create an invoice or checkout to start accepting payments</p>
            <div className="flex gap-2 justify-center">
              <a
                href="/merchant/invoices/new"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700"
              >
                <FileText size={18} strokeWidth={2} />
                Create Invoice
              </a>
              <a
                href="/merchant/checkouts/new"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700"
              >
                <CreditCard size={18} strokeWidth={2} />
                Create Checkout
              </a>
            </div>
          </div>
        ) : (
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-gray-100">
                <tr>
                  <th className={thClass}>Transaction</th>
                  <th className={`${thClass} hidden lg:table-cell`}>Customer</th>
                  <th className={thClass}>Amount</th>
                  <th className={thClass}>Status</th>
                  <th className={`${thClass} hidden md:table-cell`}>Created</th>
                  <th className="px-4 sm:px-5 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredTransactions.map((tx) => {
                  const isInvoice = tx.type ? tx.type === 'invoice' : tx.reference.startsWith('inv_')
                  const type = isInvoice ? 'invoice' : 'checkout'
                  const status = getStatusMeta(tx.status)
                  const customer = tx.customerName || tx.customerEmail || '—'
                  const checkoutLink = `${window.location.origin}/checkout/${tx.reference}`
                  return (
                    <tr key={tx.id} className="group transition-colors hover:bg-gray-50/70">
                      <td className="px-4 sm:px-5 py-4">
                        <p className="font-mono text-[13px] text-gray-900 whitespace-nowrap">{tx.reference}</p>
                        <p className="mt-0.5 text-[11px] text-gray-400">{isInvoice ? 'Invoice' : 'Checkout'}</p>
                      </td>
                      <td className="hidden lg:table-cell px-4 sm:px-5 py-4">
                        <p className="max-w-[220px] truncate text-sm text-gray-700">{customer}</p>
                        {tx.customerEmail && tx.customerName && (
                          <p className="mt-0.5 max-w-[220px] truncate text-xs text-gray-400">{tx.customerEmail}</p>
                        )}
                      </td>
                      <td className="px-4 sm:px-5 py-4 whitespace-nowrap">
                        <p className="text-sm font-medium text-gray-900 tabular-nums">{formatNaira(tx.nairaValue)}</p>
                        <p className="mt-0.5 text-xs text-gray-400 tabular-nums">{formatUsdc(tx.usdValue || 0)}</p>
                      </td>
                      <td className="px-4 sm:px-5 py-4 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${status.text}`}>
                          <span className={`h-1.5 w-1.5 ${status.dot}`} />
                          {status.label}
                        </span>
                      </td>
                      <td className="hidden md:table-cell px-4 sm:px-5 py-4 text-sm text-gray-500 whitespace-nowrap">
                        {formatDate(tx.createdAt)}
                      </td>
                      <td className="px-4 sm:px-5 py-4">
                        <div className="flex items-center justify-end gap-0.5">
                          {isInvoice && 'address' in tx && tx.status === 'pending' && tx.address && (
                            <button
                              onClick={() => copyText(tx.address!)}
                              className="flex h-8 w-8 items-center justify-center text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900"
                              title={tx.paymentMethod === 'ngn' ? 'Copy account number' : 'Copy wallet address'}
                            >
                              <Copy size={15} strokeWidth={2} />
                            </button>
                          )}
                          {!isInvoice && (
                            <>
                              <button
                                onClick={() => copyText(checkoutLink)}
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
                            </>
                          )}
                          <a
                            href={`/merchant/${type}s/${tx.id}`}
                            className="flex h-8 w-8 items-center justify-center text-gray-300 transition-colors group-hover:text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                            title="View details"
                          >
                            <ChevronRight size={16} strokeWidth={2} />
                          </a>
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
          ) : filteredTransactions.length === 0 ? null : (
            filteredTransactions.map((tx) => {
              const isInvoice = tx.type ? tx.type === 'invoice' : tx.reference.startsWith('inv_')
              const type = isInvoice ? 'invoice' : 'checkout'
              const status = getStatusMeta(tx.status)
              const checkoutLink = `${window.location.origin}/checkout/${tx.reference}`
              return (
                <div key={tx.id} className="px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[13px] text-gray-900">{tx.reference}</p>
                      <p className="mt-0.5 text-[11px] text-gray-400">{isInvoice ? 'Invoice' : 'Checkout'}</p>
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${status.text}`}>
                      <span className={`h-1.5 w-1.5 ${status.dot}`} />
                      {status.label}
                    </span>
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-gray-900 tabular-nums">{formatNaira(tx.nairaValue)}</p>
                      <p className="mt-0.5 text-xs text-gray-400 tabular-nums">{formatUsdc(tx.usdValue || 0)}</p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[11px] text-gray-400">{formatDate(tx.createdAt)}</p>
                      {(tx.customerName || tx.customerEmail) && (
                        <p className="mt-0.5 truncate text-xs text-gray-500">{tx.customerName || tx.customerEmail}</p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-end gap-1 border-t border-gray-50 pt-3">
                    {isInvoice && 'address' in tx && tx.status === 'pending' && tx.address && (
                      <button
                        onClick={() => copyText(tx.address!)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-900"
                        title={tx.paymentMethod === 'ngn' ? 'Copy account number' : 'Copy wallet address'}
                      >
                        <Copy size={15} strokeWidth={2} />
                      </button>
                    )}
                    {!isInvoice && (
                      <>
                        <button
                          onClick={() => copyText(checkoutLink)}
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
                      </>
                    )}
                    <a
                      href={`/merchant/${type}s/${tx.id}`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-green-800 hover:bg-green-50"
                    >
                      View <ChevronRight size={14} strokeWidth={2} />
                    </a>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}