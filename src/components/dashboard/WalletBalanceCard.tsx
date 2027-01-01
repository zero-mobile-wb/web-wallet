import { ArrowLeftRight } from 'lucide-react'

interface Props {
  balance: string
  fiatBalance?: string
  fiatLabel?: string
  symbol?: string
  logo?: string
  showFiat?: boolean
  onToggleFiat?: () => void
  refreshing?: boolean
}

export default function WalletBalanceCard({ balance, fiatBalance, fiatLabel, symbol = 'SOL', logo, showFiat, onToggleFiat, refreshing = false }: Props) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          {logo ? (
            <img src={logo} alt={symbol} className="w-6 h-6 rounded-full ring-1 ring-black/5" />
          ) : (
            <div className="w-6 h-6 rounded-full bg-gray-100" />
          )}
          <p className="text-sm text-gray-500 font-medium">{symbol}</p>
        </div>
        {onToggleFiat && (
          <button
            type="button"
            onClick={onToggleFiat}
            title={showFiat ? 'Show in USD' : 'Show in Naira'}
            aria-label={showFiat ? 'Show in USD' : 'Show in Naira'}
            className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:text-black hover:bg-gray-50 transition-colors"
          >
            <ArrowLeftRight size={14} strokeWidth={2} />
          </button>
        )}
      </div>
      <p className="text-2xl sm:text-3xl font-bold text-black tabular-nums">{refreshing ? <span className="inline-block h-8 w-28 animate-pulse rounded bg-gray-100 align-middle" aria-label={`Refreshing ${symbol} balance`} /> : showFiat && fiatBalance ? fiatBalance : balance}</p>
      <p className="text-xs text-gray-400 mt-2">{refreshing ? <span className="inline-block h-3 w-36 animate-pulse rounded bg-gray-100 align-middle" /> : showFiat && fiatLabel ? fiatLabel : 'Self-custody wallet'}</p>
    </div>
  )
}
