import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'
import type { PayoutQuote } from '../types'

interface PayoutQuoteProps {
  quote: PayoutQuote | null
  onBack: () => void
  onConfirm: () => void
  loading?: boolean
}

export default function PayoutQuote({ quote, onBack, onConfirm, loading }: PayoutQuoteProps) {
  if (!quote) return null

  const totalUsd = quote.totalUsdc
  const totalNgn = quote.estimatedNgn

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-gray-900">Payout Quote</h3>
        <button onClick={onBack} className="text-sm text-primary hover:underline">← Back</button>
      </div>

      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-3">
        {quote.tokens.map((t, i) => (
          <div key={i} className="flex items-center justify-between text-sm">
            <span className="text-gray-600">{t.symbol || t.mint.slice(0, 6)}</span>
            <span className="font-medium">${t.usdcOut.toFixed(2)} USDC</span>
          </div>
        ))}
        <div className="border-t border-gray-200 pt-2 flex items-center justify-between">
          <span className="font-semibold text-gray-900">Total USDC</span>
          <span className="font-bold text-lg">${totalUsd.toFixed(2)}</span>
        </div>
      </div>

      <div className="rounded-xl border border-green-200 bg-green-50 p-4 space-y-2">
        <div className="flex items-center gap-2 text-green-800">
          <CheckCircle2 size={18} strokeWidth={2} />
          <span className="font-medium">Estimated NGN Payout</span>
        </div>
        <div className="text-2xl font-bold text-green-900">₦{totalNgn.toLocaleString()}</div>
        <div className="text-xs text-green-700">
          Rate: 1 USDC ≈ ₦{quote.flipeetRate?.toLocaleString() || '—'}
        </div>
      </div>

      {quote.errors.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-1">
          {quote.errors.map((e, i) => (
            <div key={i} className="flex items-center gap-2 text-red-700 text-sm">
              <AlertCircle size={16} strokeWidth={2} />
              <span>{e}</span>
            </div>
          ))}
        </div>
      )}

      <button
        onClick={onConfirm}
        disabled={loading || !quote.valid}
        className="w-full py-3.5 rounded-xl bg-primary text-white font-medium hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {loading ? (
          <span className="flex items-center justify-center gap-2">
            <Loader2 size={18} strokeWidth={2} className="animate-spin" />
            Processing...
          </span>
        ) : (
          'Continue to Bank Details'
        )}
      </button>
    </div>
  )
}