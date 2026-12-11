import { useState, useEffect } from 'react'
import {
  Search,
  CheckCircle,
  Clock,
  XCircle,
  AlertCircle,
  ChevronRight,
  QrCode,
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

function getStatusBadge(status: string) {
  const configs: Record<string, { icon: React.ReactNode; label: string; className: string }> = {
    completed: { icon: <CheckCircle size={12} strokeWidth={2} />, label: 'Completed', className: 'bg-green-100 text-green-700' },
    pending: { icon: <Clock size={12} strokeWidth={2} className="animate-spin" />, label: 'Pending', className: 'bg-yellow-100 text-yellow-700' },
    failed: { icon: <XCircle size={12} strokeWidth={2} />, label: 'Failed', className: 'bg-red-100 text-red-700' },
    expired: { icon: <AlertCircle size={12} strokeWidth={2} />, label: 'Expired', className: 'bg-gray-100 text-gray-700' },
  }
  const cfg = configs[status] || configs.pending
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${cfg.className}`}>
      {cfg.icon}
      {cfg.label}
    </span>
  )
}

function getTypeBadge(type: string) {
  const isInvoice = type === 'invoice'
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${
      isInvoice ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
    }`}>
      {isInvoice ? <FileText size={10} strokeWidth={2} /> : <CreditCard size={10} strokeWidth={2} />}
      {isInvoice ? 'Invoice' : 'Checkout'}
    </span>
  )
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

  return (
    <div className="space-y-6 px-4 md:px-6 py-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-black">All Transactions</h1>
          <p className="text-gray-500 mt-1">Unified view of invoices and checkouts</p>
        </div>
        <div className="flex gap-2">
          <a
            href="/merchant/invoices/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700"
          >
            <FileText size={18} strokeWidth={2} />
            New Invoice
          </a>
          <a
            href="/merchant/checkouts/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700"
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
        <div className="flex gap-2">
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
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            className="px-4 py-2.5 rounded-lg border border-gray-200 focus:ring-2 focus:ring-black/10 focus:border-black outline-none bg-white min-w-[150px]"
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
          <div className="overflow-x-auto" aria-busy="true" aria-label="Loading transactions">
            <table className="w-full min-w-[820px]">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Type</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Reference</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Amount</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Customer</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Created</th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-6 py-4"><div className="h-5 w-20 bg-gray-100 rounded-full" /></td>
                    <td className="px-6 py-4"><div className="h-5 w-36 bg-gray-100 rounded" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-24 bg-gray-100 rounded" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-28 bg-gray-100 rounded" /></td>
                    <td className="px-6 py-4"><div className="h-5 w-20 bg-gray-100 rounded-full" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-28 bg-gray-100 rounded" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-16 bg-gray-100 rounded ml-auto" /></td>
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
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Type</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Reference</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Amount</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Customer</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Created</th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredTransactions.map((tx) => {
                  const isInvoice = tx.type ? tx.type === 'invoice' : tx.reference.startsWith('inv_')
                  const type = isInvoice ? 'invoice' : 'checkout'
                  return (
                    <tr key={tx.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4">{getTypeBadge(type)}</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <code className="font-mono text-sm text-gray-900 bg-gray-50 px-2 py-1 rounded">{tx.reference}</code>
                          <button
                            onClick={() => copyText(tx.reference)}
                            className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-400 hover:text-black"
                            title="Copy reference"
                          >
                            <Copy size={14} strokeWidth={2} />
                          </button>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="space-y-1">
                          {isInvoice ? (
                            <>
                              <span className="font-medium text-black tabular-nums whitespace-nowrap">{formatNaira(tx.nairaValue)}</span>
                              <span className="text-sm text-gray-500 tabular-nums whitespace-nowrap">{formatUsdc(tx.usdValue)}</span>
                            </>
                          ) : (
                            <span className="font-medium text-black">{formatNaira(tx.amount)}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div>
                          <p className="text-sm font-medium text-gray-900">{tx.customerName || tx.customerEmail || 'Anonymous'}</p>
                          {tx.customerEmail && tx.customerName && (
                            <p className="text-xs text-gray-400">{tx.customerEmail}</p>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">{getStatusBadge(tx.status)}</td>
                      <td className="px-6 py-4 text-sm text-gray-500">{formatDate(tx.createdAt)}</td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {isInvoice && 'address' in tx && tx.status === 'pending' && tx.address && (
                            <>
                              <button
                                onClick={() => copyText(tx.address!)}
                                className="w-9 h-9 rounded-lg border border-gray-200 hover:bg-gray-50 flex items-center justify-center text-gray-500 hover:text-black"
                                title="Copy deposit address"
                              >
                                <Copy size={16} strokeWidth={2} />
                              </button>
                              <button
                                className="w-9 h-9 rounded-lg border border-gray-200 hover:bg-gray-50 flex items-center justify-center text-gray-500 hover:text-black"
                                title="Show QR code"
                              >
                                <QrCode size={16} strokeWidth={2} />
                              </button>
                            </>
                          )}
                          {!isInvoice && 'checkoutUrl' in tx && tx.checkoutUrl && (
                            <>
                              <button
                                onClick={() => copyText(tx.checkoutUrl!)}
                                className="w-9 h-9 rounded-lg border border-gray-200 hover:bg-gray-50 flex items-center justify-center text-gray-500 hover:text-black"
                                title="Copy checkout link"
                              >
                                <Copy size={16} strokeWidth={2} />
                              </button>
                              <a
                                href={tx.checkoutUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-9 h-9 rounded-lg border border-gray-200 hover:bg-gray-50 flex items-center justify-center text-gray-500 hover:text-black"
                                title="Open checkout page"
                              >
                                <ExternalLink size={16} strokeWidth={2} />
                              </a>
                            </>
                          )}
                          <a
                            href={`/merchant/${type}s/${tx.id}`}
                            className="w-9 h-9 rounded-lg border border-gray-200 hover:bg-gray-50 flex items-center justify-center text-gray-500 hover:text-black"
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
      </div>
    </div>
  )
}