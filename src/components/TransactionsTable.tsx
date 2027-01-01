import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, Eye } from 'lucide-react'
import {
  type UnifiedTx,
  statusDotClass,
  statusLabel,
  statusPillClass,
} from '../lib/transactionRows'
import StablecoinLogo, { type Stablecoin } from './StablecoinLogo'

function formatDateParts(date: string): { day: string; time: string } {
  if (!date) return { day: '—', time: '' }
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) return { day: date, time: '' }
  return {
    day: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
    time: d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
  }
}

// Shared transaction table used by /transactions and the Dashboard "Recent
// Transactions" card. Clean five-column layout; every row previews the
// transaction on its own page.
export default function TransactionsTable({ rows }: { rows: UnifiedTx[] }) {
  const navigate = useNavigate()
  const location = useLocation()

  const openTransaction = (tx: UnifiedTx) => {
    navigate(`/transactions/${encodeURIComponent(tx.reference)}`, {
      state: { tx, from: location.pathname },
    })
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50/80">
            <th className="px-3 py-3 text-[11px] font-medium uppercase tracking-wider text-gray-400 whitespace-nowrap sm:px-5">
              Transaction
            </th>
            <th className="px-3 py-3 text-[11px] font-medium uppercase tracking-wider text-gray-400 whitespace-nowrap sm:px-5">
              Amount
            </th>
            <th className="hidden px-3 py-3 text-[11px] font-medium uppercase tracking-wider text-gray-400 whitespace-nowrap sm:table-cell sm:px-5">
              Status
            </th>
            <th className="hidden px-5 py-3 text-[11px] font-medium uppercase tracking-wider text-gray-400 whitespace-nowrap sm:table-cell">
              Date
            </th>
            <th className="hidden px-5 py-3 text-right text-[11px] font-medium uppercase tracking-wider text-gray-400 whitespace-nowrap sm:table-cell">
              <span className="sr-only">Action</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((tx) => {
            const isIn = tx.direction === 'in'
            const { day, time } = formatDateParts(tx.date)
            const DirectionIcon = isIn ? ArrowDownLeft : ArrowUpRight
            const stablecoin = String(tx.asset || '').toUpperCase()
            const coin = stablecoin === 'USDC' || stablecoin === 'USDT' ? stablecoin as Stablecoin : null
            const labelWithoutCoin = coin ? tx.label.replace(new RegExp(`\\s+${coin}$`, 'i'), '') : tx.label
            const amountWithoutCoin = coin ? tx.amountText.replace(new RegExp(`\\s*${coin}$`, 'i'), '') : tx.amountText
            return (
              <tr
                key={tx.reference}
                onClick={() => openTransaction(tx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    openTransaction(tx)
                  }
                }}
                tabIndex={0}
                className="group cursor-pointer transition-colors hover:bg-green-50/40 focus:bg-green-50/40 focus:outline-none"
              >
                <td className="px-3 py-3.5 sm:px-5 sm:py-4">
                  <div className="flex items-center gap-2.5 min-w-0 sm:gap-3">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full sm:h-9 sm:w-9 ${
                        isIn ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      <DirectionIcon size={16} strokeWidth={2} />
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-medium text-gray-900 truncate" aria-label={tx.label}>{labelWithoutCoin}{coin && <StablecoinLogo symbol={coin} size={15} />}</p>
                      <p
                        className="mt-0.5 hidden max-w-[220px] truncate font-mono text-[11px] text-gray-400 sm:block"
                        title={tx.reference}
                      >
                        {tx.reference}
                      </p>
                      <span
                        className={`mt-1 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium sm:hidden ${statusPillClass(tx.status)}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass(tx.status)}`} />
                        {statusLabel(tx.status)}
                      </span>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3.5 text-right whitespace-nowrap sm:px-5 sm:py-4 sm:text-left">
                  <p
                    className={`text-sm font-medium tabular-nums ${
                      isIn ? 'text-green-700' : 'text-gray-900'
                    }`}
                  >
                    {isIn ? '+' : '−'}{amountWithoutCoin}{coin && <StablecoinLogo symbol={coin} size={17} className="ml-1.5 align-[-3px]" />}
                  </p>
                  {tx.fiatText && (
                    <p className="mt-0.5 text-xs text-gray-400 tabular-nums">{tx.fiatText}</p>
                  )}
                </td>
                <td className="hidden px-3 py-3.5 whitespace-nowrap sm:table-cell sm:px-5 sm:py-4">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusPillClass(tx.status)}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass(tx.status)}`} />
                    {statusLabel(tx.status)}
                  </span>
                </td>
                <td className="hidden px-5 py-4 whitespace-nowrap sm:table-cell">
                  <p className="text-sm text-gray-700 tabular-nums">{day}</p>
                  {time && <p className="mt-0.5 text-xs text-gray-400 tabular-nums">{time}</p>}
                </td>
                <td className="hidden px-5 py-4 text-right whitespace-nowrap sm:table-cell">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      openTransaction(tx)
                    }}
                    aria-label={`View transaction ${tx.reference}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:border-green-200 hover:bg-green-50 hover:text-green-800 focus:outline-none focus:ring-2 focus:ring-green-700/20"
                  >
                    <Eye size={14} />
                    <span className="hidden sm:inline">View</span>
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
