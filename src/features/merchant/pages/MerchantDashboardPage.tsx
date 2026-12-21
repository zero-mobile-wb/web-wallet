import { useState, useEffect, useMemo, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  FileText,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  RefreshCw,
} from 'lucide-react'
import SquareMorphLoader from '../../../components/SquareMorphLoader'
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

// ---------------------------------------------------------------------------
// Sales chart
// ---------------------------------------------------------------------------

const DEFAULT_CHART_W = 960
const CHART_H = 200
const PAD = { top: 14, right: 18, bottom: 26, left: 60 }
const GREEN = '#166534'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Round up to 1/2/2.5/5/10 x 10^n so the y-axis lands on readable tick values.
function niceCeil(value: number): number {
  if (!(value > 0)) return 1
  const exp = Math.floor(Math.log10(value))
  const base = 10 ** exp
  const frac = value / base
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10
  return nice * base
}

function compactNaira(value: number): string {
  if (value >= 1_000_000) return `₦${(value / 1_000_000).toFixed(value % 1_000_000 ? 1 : 0)}M`
  if (value >= 1_000) return `₦${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`
  return `₦${Math.round(value)}`
}

// 'YYYY-MM-DD' parsed with new Date() is UTC midnight, which shifts a day back
// in negative-offset timezones, so read the parts straight out of the string.
function formatChartDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`
}

// Fritsch–Carlson monotone cubic interpolation: smooth, but never overshoots
// the data, so the curve can't dip below zero on flat sales days.
function monotonePath(pts: ReadonlyArray<readonly [number, number]>): string {
  const n = pts.length
  if (n === 0) return ''
  const r = (v: number) => Math.round(v * 100) / 100
  if (n === 1) return `M${r(pts[0][0])} ${r(pts[0][1])}`
  if (n === 2) return `M${r(pts[0][0])} ${r(pts[0][1])} L${r(pts[1][0])} ${r(pts[1][1])}`

  const h: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0]
    h.push(dx)
    slope.push(dx === 0 ? 0 : (pts[i + 1][1] - pts[i][1]) / dx)
  }

  const m: number[] = new Array(n)
  m[0] = slope[0]
  m[n - 1] = slope[n - 2]
  for (let i = 1; i < n - 1; i++) {
    m[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2
  }
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = m[i] / slope[i]
    const b = m[i + 1] / slope[i]
    const mag = a * a + b * b
    if (mag > 9) {
      const t = 3 / Math.sqrt(mag)
      m[i] = t * a * slope[i]
      m[i + 1] = t * b * slope[i]
    }
  }

  let d = `M${r(pts[0][0])} ${r(pts[0][1])}`
  for (let i = 0; i < n - 1; i++) {
    const third = h[i] / 3
    d += ` C${r(pts[i][0] + third)} ${r(pts[i][1] + m[i] * third)},` +
      ` ${r(pts[i + 1][0] - third)} ${r(pts[i + 1][1] - m[i + 1] * third)},` +
      ` ${r(pts[i + 1][0])} ${r(pts[i + 1][1])}`
  }
  return d
}

function SalesChart({ data }: { data: { date: string; naira: number }[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [chartW, setChartW] = useState(DEFAULT_CHART_W)

  // Match the viewBox width to the rendered width so the chart spans the full
  // card edge-to-edge at a constant height — no right-hand gap and no
  // squashing on narrow screens.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      setChartW(Math.max(280, Math.round(entries[0].contentRect.width)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const plotW = chartW - PAD.left - PAD.right
  const plotH = CHART_H - PAD.top - PAD.bottom
  const baseline = PAD.top + plotH

  const maxVal = useMemo(() => niceCeil(Math.max(...data.map((d) => d.naira), 0)), [data])
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxVal)

  const stepX = data.length > 1 ? plotW / (data.length - 1) : 0
  const xAt = (i: number) => (data.length > 1 ? PAD.left + i * stepX : PAD.left + plotW / 2)
  const yAt = (v: number) => baseline - (v / maxVal) * plotH

  const pts = data.map((d, i) => [xAt(i), yAt(d.naira)] as const)
  const line = monotonePath(pts)
  const area =
    data.length > 1
      ? `${line} L${Math.round(xAt(data.length - 1) * 100) / 100} ${baseline} L${Math.round(xAt(0) * 100) / 100} ${baseline} Z`
      : ''

  // Evenly spaced date labels, thinned out to fit the current width.
  const labelSlots = Math.max(4, Math.floor(chartW / 120))
  const labelEvery = Math.max(1, Math.ceil(data.length / labelSlots))
  const labelIndices = data.map((_, i) => i).filter((i) => i % labelEvery === 0)
  if (data.length > 1 && !labelIndices.includes(data.length - 1)) labelIndices.push(data.length - 1)

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (data.length === 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const vx = ((e.clientX - rect.left) / rect.width) * chartW
    const i = stepX > 0 ? Math.round((vx - PAD.left) / stepX) : 0
    setHover(Math.max(0, Math.min(data.length - 1, i)))
  }

  const hovered = hover !== null ? data[hover] : undefined

  return (
    <div ref={wrapRef} className="relative w-full">
      <svg
        viewBox={`0 0 ${chartW} ${CHART_H}`}
        className="w-full block touch-none"
        style={{ height: CHART_H }}
        role="img"
        aria-label="Daily sales for the last 30 days"
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="salesArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={GREEN} stopOpacity="0.08" />
            <stop offset="100%" stopColor={GREEN} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines + y-axis value labels */}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={PAD.left + plotW}
              y1={yAt(t)}
              y2={yAt(t)}
              stroke={t === 0 ? '#e5e7eb' : '#f1f5f9'}
              strokeWidth={1}
            />
            <text
              x={PAD.left - 12}
              y={yAt(t)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize="12"
              fill="#94a3b8"
            >
              {compactNaira(t)}
            </text>
          </g>
        ))}

        {/* X-axis date labels */}
        {labelIndices.map((i) => (
          <text
            key={i}
            x={xAt(i)}
            y={baseline + 20}
            textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}
            fontSize="12"
            fill="#94a3b8"
          >
            {formatChartDate(data[i].date)}
          </text>
        ))}

        {area && <path d={area} fill="url(#salesArea)" />}
        <path
          d={line}
          fill="none"
          stroke={GREEN}
          strokeWidth={1.25}
          strokeOpacity={0.85}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Hover crosshair + point */}
        {hovered && hover !== null && (
          <g>
            <line
              x1={xAt(hover)}
              x2={xAt(hover)}
              y1={PAD.top}
              y2={baseline}
              stroke={GREEN}
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity="0.3"
            />
            <circle cx={xAt(hover)} cy={yAt(hovered.naira)} r={3.5} fill="#fff" stroke={GREEN} strokeWidth={1.5} />
          </g>
        )}
      </svg>

      {hovered && hover !== null && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[130%] whitespace-nowrap rounded-lg border border-gray-200 bg-white px-3 py-2 text-left shadow-sm"
          style={{ left: `${(xAt(hover) / chartW) * 100}%`, top: `${(yAt(hovered.naira) / CHART_H) * 100}%` }}
        >
          <p className="text-[11px] text-gray-500">{formatChartDate(hovered.date)}</p>
          <p className="text-sm font-semibold text-gray-900 tabular-nums">{formatNaira(hovered.naira)}</p>
        </div>
      )}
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

  const series = useMemo(
    () => [...(stats?.dailySales || [])].sort((a, b) => a.date.localeCompare(b.date)),
    [stats],
  )

  // Real period-over-period change: second half of the window vs the first.
  const trend = useMemo(() => {
    if (series.length < 2) return null
    const half = Math.floor(series.length / 2)
    const prev = series.slice(0, half).reduce((sum, d) => sum + d.naira, 0)
    const curr = series.slice(half).reduce((sum, d) => sum + d.naira, 0)
    if (prev <= 0) return curr > 0 ? { up: true, label: 'New' } : null
    const pct = Math.round(((curr - prev) / prev) * 100)
    return { up: pct >= 0, label: `${pct >= 0 ? '+' : ''}${pct}%` }
  }, [series])

  const thClass = 'px-4 sm:px-5 py-3 text-left text-[11px] font-medium text-gray-400 uppercase tracking-wider whitespace-nowrap'

  return (
    <div className="space-y-6 px-4 md:px-6 py-6">
      {/* Header */}
      <div>
        <h1 className="text-xl md:text-2xl font-semibold text-black">Dashboard</h1>
        <p className="text-sm text-gray-500 mt-1">Welcome back, {account?.name || 'Merchant'}</p>
      </div>

      {/* Sales Overview */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-black">Sales Overview (30 days)</h2>
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <RefreshCw size={14} className="cursor-pointer hover:text-black" onClick={loadData} />
            <span>Refresh</span>
          </div>
        </div>

        {/* Stats row — flat figures, no filled panels behind them */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-6 mb-6 pb-6 border-b border-gray-100">
          <StatItem
            label="Total Sales (30d)"
            value={formatNaira(stats?.totalSalesNaira || 0)}
            sub={`${formatUsdc(stats?.totalSales || 0)} USDC`}
            loading={loading}
            trend={trend}
          />
          <StatItem
            label="Stablecoin Balance"
            value={formatUsdc(stats?.stablecoinBalance || 0)}
            sub="USDC available"
            loading={loading}
          />
          <StatItem
            label="VA Balance"
            value={formatNaira(vaBalance)}
            sub="Naira available"
            loading={vaBalanceLoading}
          />
          <StatItem
            label="Pending"
            value={`${stats?.pendingTransactions || 0}`}
            sub={`${stats?.completedTransactions || 0} completed · ${stats?.failedTransactions || 0} failed`}
            loading={loading}
          />
        </div>

        {/* Chart */}
        <div>
          {loading ? (
            <div className="h-52 flex items-center justify-center">
              <SquareMorphLoader label="Loading sales…" />
            </div>
          ) : series.length ? (
            <SalesChart data={series} />
          ) : (
            <div className="h-40 flex items-center justify-center">
              <p className="text-sm text-gray-400">No sales data yet</p>
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions — table under the Sales Overview */}
      <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-5 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-black">Recent Transactions</h2>
          <Link to="/merchant/transactions" className="text-sm text-green-600 hover:underline flex items-center gap-1">
            View all <ChevronRight size={12} strokeWidth={2} />
          </Link>
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-gray-100">
              <tr>
                <th className={thClass}>Transaction</th>
                <th className={`${thClass} hidden md:table-cell`}>Customer</th>
                <th className={thClass}>Amount</th>
                <th className={thClass}>Status</th>
                <th className={`${thClass} hidden sm:table-cell`}>Date</th>
                <th className="px-4 sm:px-5 py-3"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 sm:px-5 py-4">
                      <div className="h-4 w-32 bg-gray-100" />
                      <div className="mt-2 h-3 w-14 bg-gray-100" />
                    </td>
                    <td className="hidden md:table-cell px-4 sm:px-5 py-4"><div className="h-4 w-24 bg-gray-100" /></td>
                    <td className="px-4 sm:px-5 py-4">
                      <div className="h-4 w-20 bg-gray-100" />
                      <div className="mt-2 h-3 w-12 bg-gray-100" />
                    </td>
                    <td className="px-4 sm:px-5 py-4"><div className="h-3 w-16 bg-gray-100" /></td>
                    <td className="hidden sm:table-cell px-4 sm:px-5 py-4"><div className="h-4 w-28 bg-gray-100" /></td>
                    <td className="px-4 sm:px-5 py-4"><div className="ml-auto h-4 w-4 bg-gray-100" /></td>
                  </tr>
                ))
              ) : recentTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-14 text-center">
                    <FileText size={28} strokeWidth={1.5} className="mx-auto mb-2 text-gray-200" />
                    <p className="text-sm text-gray-500">No transactions yet</p>
                    <p className="text-xs text-gray-400 mt-0.5">Create an invoice or checkout to start</p>
                  </td>
                </tr>
              ) : (
                recentTransactions.map((tx) => {
                  const isInvoice = tx.type ? tx.type === 'invoice' : tx.reference.startsWith('inv_')
                  const status = getStatusMeta(tx.status)
                  const customer = tx.customerName || tx.customerEmail || '—'
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => navigate(`/merchant/${isInvoice ? 'invoices' : 'checkouts'}/${tx.id}`)}
                      className="group cursor-pointer transition-colors hover:bg-gray-50/70"
                    >
                      <td className="px-4 sm:px-5 py-4">
                        <p className="font-mono text-[13px] text-gray-900 whitespace-nowrap">{tx.reference}</p>
                        <p className="mt-0.5 text-[11px] text-gray-400">{isInvoice ? 'Invoice' : 'Checkout'}</p>
                      </td>
                      <td className="hidden md:table-cell px-4 sm:px-5 py-4">
                        <p className="text-sm text-gray-700 truncate max-w-[220px]">{customer}</p>
                        {tx.customerEmail && tx.customerName && (
                          <p className="mt-0.5 text-xs text-gray-400 truncate max-w-[220px]">{tx.customerEmail}</p>
                        )}
                      </td>
                      <td className="px-4 sm:px-5 py-4 whitespace-nowrap">
                        <p className="text-sm font-medium text-gray-900 tabular-nums">{formatNaira(tx.nairaValue)}</p>
                        <p className="mt-0.5 text-xs text-gray-400 tabular-nums">{formatUsdc(tx.usdValue)}</p>
                      </td>
                      <td className="px-4 sm:px-5 py-4 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${status.text}`}>
                          <span className={`h-1.5 w-1.5 ${status.dot}`} />
                          {status.label}
                        </span>
                      </td>
                      <td className="hidden sm:table-cell px-4 sm:px-5 py-4 text-sm text-gray-500 whitespace-nowrap">
                        {formatDate(tx.createdAt)}
                      </td>
                      <td className="px-4 sm:px-5 py-4 text-right">
                        <ChevronRight
                          size={16}
                          strokeWidth={2}
                          className="inline text-gray-300 transition-colors group-hover:text-gray-600"
                        />
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile list */}
        <div className="md:hidden divide-y divide-gray-50">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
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
          ) : recentTransactions.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <FileText size={28} strokeWidth={1.5} className="mx-auto mb-2 text-gray-200" />
              <p className="text-sm text-gray-500">No transactions yet</p>
              <p className="mt-0.5 text-xs text-gray-400">Create an invoice or checkout to start</p>
            </div>
          ) : (
            recentTransactions.map((tx) => {
              const isInvoice = tx.type ? tx.type === 'invoice' : tx.reference.startsWith('inv_')
              const status = getStatusMeta(tx.status)
              return (
                <button
                  key={tx.id}
                  onClick={() => navigate(`/merchant/${isInvoice ? 'invoices' : 'checkouts'}/${tx.id}`)}
                  className="w-full px-4 py-4 text-left transition-colors hover:bg-gray-50/70"
                >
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
                      <p className="mt-0.5 text-xs text-gray-400 tabular-nums">{formatUsdc(tx.usdValue)}</p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[11px] text-gray-400">{formatDate(tx.createdAt)}</p>
                      {(tx.customerName || tx.customerEmail) && (
                        <p className="mt-0.5 truncate text-xs text-gray-500">{tx.customerName || tx.customerEmail}</p>
                      )}
                    </div>
                  </div>
                </button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

function StatItem({
  label,
  value,
  sub,
  loading,
  trend,
}: {
  label: string
  value: string
  sub?: string
  loading?: boolean
  trend?: { up: boolean; label: string } | null
}) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider truncate">{label}</p>
      {loading ? (
        <>
          <div className="mt-2 h-6 w-24 bg-gray-100 animate-pulse rounded" />
          <div className="mt-2 h-3 w-16 bg-gray-100 animate-pulse rounded" />
        </>
      ) : (
        <>
          <p className="mt-1.5 text-lg sm:text-xl font-medium text-gray-900 tabular-nums truncate">{value}</p>
          {sub && <p className="mt-0.5 text-xs text-gray-500 truncate">{sub}</p>}
          {trend && (
            <p className="mt-1.5 inline-flex items-center gap-1 text-xs">
              {trend.up
                ? <TrendingUp size={13} strokeWidth={2} className="text-green-700" />
                : <TrendingDown size={13} strokeWidth={2} className="text-red-600" />}
              <span className={trend.up ? 'text-green-700' : 'text-red-600'}>{trend.label}</span>
              <span className="text-gray-400">vs previous period</span>
            </p>
          )}
        </>
      )}
    </div>
  )
}
