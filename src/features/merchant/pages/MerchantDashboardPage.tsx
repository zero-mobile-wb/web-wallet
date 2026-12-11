import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  FileText,
  CreditCard,
  ChevronRight,
  TrendingUp,
  DollarSign,
  Wallet,
  Clock,
  RefreshCw,
  CheckCircle,
  XCircle,
  AlertCircle,
  Loader2,
} from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { merchantApi } from '../services/merchantApi'
import { zerospendApi } from '../../../services/zerospend'
import type { Invoice, Checkout, MerchantStats } from '../types'

function formatNaira(amount: number): string {
  return `₦${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
}

function formatUsdc(amount: number): string {
  return `$${Number(amount).toFixed(2)}`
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

function getStatusColor(status: string): string {
  switch (status) {
    case 'completed': return 'bg-green-100 text-green-700'
    case 'pending': return 'bg-yellow-100 text-yellow-700'
    case 'failed': return 'bg-red-100 text-red-700'
    case 'expired': return 'bg-gray-100 text-gray-700'
    default: return 'bg-gray-100 text-gray-700'
  }
}

function getStatusIcon(status: string) {
  switch (status) {
    case 'completed': return <CheckCircle size={12} strokeWidth={2} className="text-green-600" />
    case 'pending': return <Clock size={12} strokeWidth={2} className="text-yellow-600 animate-spin" />
    case 'failed': return <XCircle size={12} strokeWidth={2} className="text-red-600" />
    case 'expired': return <AlertCircle size={12} strokeWidth={2} className="text-gray-500" />
    default: return <Clock size={12} strokeWidth={2} className="text-gray-500" />
  }
}

function getTypeBadge(isInvoice: boolean) {
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${
      isInvoice ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
    }`}>
      {isInvoice ? <FileText size={10} strokeWidth={2} /> : <CreditCard size={10} strokeWidth={2} />}
      {isInvoice ? 'Invoice' : 'Checkout'}
    </span>
  )
}

// Simple line chart component using SVG. Coordinates are in a 0–100
// viewBox space (numbers only — SVG paths don't accept percentages).
function LineChart({ data, color }: { data: number[]; color: string }) {
  if (!data.length) return null
  const max = Math.max(...data)
  const min = Math.min(...data)
  const range = max - min || 1
  const stepX = 100 / (data.length - 1 || 1)

  const pts = data.map((val, i) => {
    const x = Math.round(i * stepX * 100) / 100
    const y = Math.round((100 - ((val - min) / range) * 80) * 100) / 100
    return [x, y] as const
  })
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ')
  const area = `${line} L100 100 L0 100 Z`

  return (
    <div className="w-full h-full relative">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
        <defs>
          <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.25" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#chartGradient)" />
        <path d={line} stroke={color} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  )
}

export default function MerchantDashboardPage() {
  const { account } = useAuth()
  const navigate = useNavigate()

  const [stats, setStats] = useState<MerchantStats | null>(null)
  const [recentTransactions, setRecentTransactions] = useState<Array<Invoice | Checkout>>([])
  const [loading, setLoading] = useState(true)
  const [vaBalance, setVaBalance] = useState<number>(0)
  const [vaBalanceLoading, setVaBalanceLoading] = useState(false)

  const loadData = async () => {
    if (!account?.token) return
    setLoading(true)
    try {
      const [statsData, transactionsData] = await Promise.all([
        merchantApi.getStats(account.token),
        merchantApi.getTransactions(account.token, 10),
      ])
      setStats(statsData)
      setRecentTransactions(transactionsData)
    } catch (e) {
      console.error('[MerchantDashboard] Failed to load:', e)
    } finally {
      setLoading(false)
    }
  }

  const loadVaBalance = async () => {
    if (!account?.token) return
    setVaBalanceLoading(true)
    try {
      const bal = await zerospendApi.vaBalance(account.token)
      setVaBalance(bal.available || 0)
    } catch {}
    finally { setVaBalanceLoading(false) }
  }

  useEffect(() => {
    loadData()
    loadVaBalance()
  }, [account?.token])

  const thClass = 'px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap'

  return (
    <div className="space-y-6 px-4 md:px-6 py-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-black">Dashboard</h1>
        <p className="text-gray-500 mt-1">Welcome back, {account?.name || 'Merchant'}</p>
      </div>

      {/* Sales Overview */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold text-black">Sales Overview (30 days)</h2>
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <RefreshCw size={14} className="cursor-pointer hover:text-black" onClick={loadData} />
            <span>Refresh</span>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-5 pb-5 border-b border-gray-100">
          <StatItem
            icon={<TrendingUp className="w-4 h-4 text-green-600" />}
            label="Total Sales (30d)"
            valueNaira={formatNaira(stats?.totalSalesNaira || 0)}
            valueUsdc={formatUsdc(stats?.totalSales || 0)}
            trend="+12%"
            trendPositive
          />
          <StatItem
            icon={<DollarSign className="w-4 h-4 text-blue-600" />}
            label="Stablecoin Balance"
            valueNaira={formatNaira((stats?.stablecoinBalance || 0) * 1500)}
            valueUsdc={formatUsdc(stats?.stablecoinBalance || 0)}
          />
          <StatItem
            icon={<Wallet className="w-4 h-4 text-purple-600" />}
            label="VA Balance"
            valueNaira={formatNaira(vaBalance)}
            valueUsdc={formatUsdc(vaBalance / 1500)}
            loading={vaBalanceLoading}
          />
          <StatItem
            icon={<Clock className="w-4 h-4 text-orange-600" />}
            label="Pending"
            valueNaira={`${stats?.pendingTransactions || 0}`}
            valueUsdc={`${stats?.completedTransactions || 0} completed`}
          />
        </div>

        {/* Chart */}
        <div className="h-40 relative">
          {loading ? (
            <div className="flex items-center justify-center h-full">
              <Loader2 size={24} strokeWidth={2} className="animate-spin text-gray-400" />
            </div>
          ) : stats?.dailySales.length ? (
            <LineChart
              data={[...stats.dailySales].sort((a, b) => a.date.localeCompare(b.date)).map(d => d.naira)}
              color="#000"
            />
          ) : (
            <div className="flex items-center justify-center h-full text-gray-400">
              <p className="text-sm">No sales data yet</p>
            </div>
          )}
          <div className="absolute bottom-0 left-0 right-0 flex justify-between text-xs text-gray-400 px-2">
            <span>30d ago</span>
            <span>Today</span>
          </div>
        </div>
      </div>

      {/* Recent Transactions — table under the Sales Overview */}
      <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="text-lg font-bold text-black">Recent Transactions</h2>
          <Link to="/merchant/transactions" className="text-sm text-green-600 hover:underline flex items-center gap-1">
            View all <ChevronRight size={12} strokeWidth={2} />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className={thClass}>Reference</th>
                <th className={thClass}>Customer</th>
                <th className={thClass}>Type</th>
                <th className={thClass}>Amount</th>
                <th className={thClass}>Status</th>
                <th className={thClass}>Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-5 py-4"><div className="h-4 w-32 bg-gray-100 rounded" /></td>
                    <td className="px-5 py-4"><div className="h-4 w-24 bg-gray-100 rounded" /></td>
                    <td className="px-5 py-4"><div className="h-5 w-16 bg-gray-100 rounded-full" /></td>
                    <td className="px-5 py-4"><div className="h-4 w-20 bg-gray-100 rounded" /></td>
                    <td className="px-5 py-4"><div className="h-5 w-20 bg-gray-100 rounded-full" /></td>
                    <td className="px-5 py-4"><div className="h-4 w-28 bg-gray-100 rounded" /></td>
                  </tr>
                ))
              ) : recentTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <FileText size={32} strokeWidth={1.5} className="mx-auto mb-2 text-gray-300" />
                    <p className="text-sm text-gray-500">No transactions yet</p>
                    <p className="text-xs text-gray-400">Create an invoice or checkout to start</p>
                  </td>
                </tr>
              ) : (
                recentTransactions.map((tx) => {
                  const isInvoice = tx.type ? tx.type === 'invoice' : tx.reference.startsWith('inv_')
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => navigate(`/merchant/${isInvoice ? 'invoices' : 'checkouts'}/${tx.id}`)}
                      className="hover:bg-gray-50 transition-colors cursor-pointer"
                    >
                      <td className="px-5 py-4">
                        <code className="font-mono text-sm text-gray-900 bg-gray-50 px-2 py-1 rounded whitespace-nowrap">{tx.reference}</code>
                      </td>
                      <td className="px-5 py-4">
                        <p className="text-sm font-medium text-gray-900 whitespace-nowrap">{tx.customerName || tx.customerEmail || 'Anonymous customer'}</p>
                        {tx.customerEmail && tx.customerName && (
                          <p className="text-xs text-gray-400 whitespace-nowrap">{tx.customerEmail}</p>
                        )}
                      </td>
                      <td className="px-5 py-4">{getTypeBadge(isInvoice)}</td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <p className="text-sm font-bold text-black tabular-nums">{formatNaira(tx.nairaValue)}</p>
                        <p className="text-xs text-gray-500 tabular-nums">{formatUsdc(tx.usdValue)}</p>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${getStatusColor(tx.status)}`}>
                          {getStatusIcon(tx.status)}
                          {tx.status.charAt(0).toUpperCase() + tx.status.slice(1)}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-sm text-gray-500 whitespace-nowrap">{formatDate(tx.createdAt)}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function StatItem({
  icon,
  label,
  valueNaira,
  valueUsdc,
  trend,
  trendPositive,
  loading,
}: {
  icon: React.ReactNode
  label: string
  valueNaira: string
  valueUsdc: string
  trend?: string
  trendPositive?: boolean
  loading?: boolean
}) {
  return (
    <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1 truncate">{label}</p>
          {loading ? (
            <div className="h-6 w-24 bg-gray-200 animate-pulse rounded" />
          ) : (
            <>
              <p className="text-xl font-bold text-black tabular-nums truncate">{valueNaira}</p>
              <p className="text-xs text-gray-500 mt-0.5 truncate">{valueUsdc}</p>
            </>
          )}
        </div>
        <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shrink-0">{icon}</div>
      </div>
      {trend && (
        <div className="mt-2 flex items-center gap-1 text-xs">
          <span className={trendPositive ? 'text-green-600' : 'text-red-600'}>{trend}</span>
          <span className="text-gray-400">vs last period</span>
        </div>
      )}
    </div>
  )
}
