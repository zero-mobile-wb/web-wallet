import { useState, useCallback } from 'react'
import { Wallet, CheckCircle2, Loader2, Coins, ChevronRight } from 'lucide-react'
import { useTokenBalances } from './hooks/useTokenBalances'
import { useJupiterValidation } from './hooks/useJupiterValidation'
import { usePayoutFlow } from './hooks/usePayoutFlow'
import { TokenSelector, PayoutQuote, PayoutConfirm, TokenAnalyticsCard } from './components'
import type { SelectedToken, SPLToken } from './types'

export default function PayoutPage() {
  useTokenBalances()
  const [selectedTokens, setSelectedTokens] = useState<SelectedToken[]>([])
  const [activeToken, setActiveToken] = useState<SelectedToken | null>(null)
  const { validations } = useJupiterValidation(selectedTokens)
  const {
    step,
    setStep,
    quote,
    reference,
    depositAddress,
    status,
    error,
    generateQuote,
    initiate,
    executeSwapsAndDeposit,
    retry,
  } = usePayoutFlow()

  const handleAddToken = useCallback((token: SPLToken) => {
    setSelectedTokens(prev => {
      if (prev.length >= 7) return prev
      if (prev.some(t => t.mint === token.mint)) return prev
      return [...prev, { ...token, amount: '' }]
    })
  }, [])

  const handleAmountChange = useCallback((index: number, amount: string) => {
    setSelectedTokens(prev => prev.map((t, i) => i === index ? { ...t, amount } : t))
  }, [])

  const handleRemoveToken = useCallback((index: number) => {
    setSelectedTokens(prev => prev.filter((_, i) => i !== index))
    setActiveToken(prev => prev && prev.mint === selectedTokens[index].mint ? null : prev)
  }, [selectedTokens])

  const handleGenerateQuote = useCallback(() => {
    generateQuote(selectedTokens)
  }, [generateQuote, selectedTokens])

  const handleInitiate = useCallback((recipientData: any) => {
    initiate({ totalUsdc: quote!.totalUsdc, recipient: recipientData, reference: `payout_${Date.now()}` })
  }, [initiate, quote])

  const handleExecute = useCallback(async () => {
    await executeSwapsAndDeposit()
  }, [executeSwapsAndDeposit])

  const renderStep = () => {
    switch (step) {
      case 'select':
        return (
          <TokenSelector
            selectedTokens={selectedTokens}
            onAddToken={handleAddToken}
            onAmountChange={handleAmountChange}
            onRemoveToken={handleRemoveToken}
            validations={validations}
            onTokenClick={setActiveToken}
            activeToken={activeToken}
          />
        )
      case 'quote':
        return (
          <PayoutQuote
            quote={quote}
            onBack={() => setStep('select')}
            onConfirm={handleGenerateQuote}
          />
        )
      case 'confirm':
        return (
          <PayoutConfirm
            quote={quote}
            onBack={() => setStep('quote')}
            onSubmit={handleInitiate}
          />
        )
      case 'swapping':
        return (
          <div className="text-center py-8">
            <Loader2 size={48} strokeWidth={2} className="mx-auto animate-spin text-primary mb-4" />
            <h3 className="text-lg font-semibold text-gray-900">Building swap transactions...</h3>
            <p className="text-gray-500 mt-1">Please sign each transaction in your wallet.</p>
          </div>
        )
      case 'depositing':
        return (
          <div className="space-y-4 text-center">
            <div className="mx-auto w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <Wallet size={32} strokeWidth={2} />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">Send USDC to Complete Payout</h3>
            <p className="text-gray-500">
              Send <strong className="text-gray-900">{quote?.totalUsdc?.toFixed(2)} USDC</strong> to:
            </p>
            <div className="bg-white rounded-xl p-4 font-mono text-sm break-all text-primary border border-gray-100">
              {depositAddress}
            </div>
            <button
              onClick={handleExecute}
              className="w-full py-3.5 rounded-xl bg-primary text-white font-medium hover:bg-primary/90"
            >
              I've Sent USDC — Check Status
            </button>
            {error && <p className="text-red-600 text-sm">{error}</p>}
          </div>
        )
      case 'done':
        return (
          <div className="text-center py-8">
            <div className="mx-auto w-20 h-20 rounded-full bg-green-100 flex items-center justify-center text-green-600">
              <CheckCircle2 size={32} strokeWidth={2.5} />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mt-4">Payout Sent!</h3>
            <p className="text-gray-500 mt-1">₦{status?.estimatedNgn?.toLocaleString()} sent to {status?.recipient?.bankName}</p>
            <div className="mt-4 p-4 bg-white rounded-xl text-sm border border-gray-100">
              <div className="font-medium">Reference: {reference}</div>
              <div className="text-gray-500">Status: {status?.status}</div>
            </div>
          </div>
        )
      case 'error':
        return (
          <div className="text-center py-8">
            <div className="mx-auto w-20 h-20 rounded-full bg-red-100 flex items-center justify-center text-red-600">
              <Loader2 size={32} strokeWidth={2} />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mt-4">Payout Failed</h3>
            <p className="text-red-600 mt-1">{error || 'Unknown error'}</p>
            <button onClick={retry} className="mt-4 w-full py-3.5 rounded-xl bg-primary text-white font-medium hover:bg-primary/90">
              Retry
            </button>
          </div>
        )
      default:
        return null
    }
  }

  return (
        <div className="min-h-screen bg-white text-black overflow-x-hidden">
          <div className={`transition-all duration-300 ease-in-out min-h-screen pt-14 md:pt-0`}>
            <div className="px-4 py-6">
        <div className="mb-6">
          <div className="flex items-center gap-2 text-primary mb-2">
            <Wallet size={20} />
            <span className="font-semibold">Payout</span>
          </div>
          <h1 className="text-xl font-bold text-gray-900">Send Tokens to Naira</h1>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left — Payout Card */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              {renderStep()}
            </div>
          </div>

          {/* Right — Token Analytics (one at a time) */}
          <div className="lg:col-span-1">
            {activeToken ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-lg font-semibold text-gray-900">Token Analytics</h3>
                  <button
                    onClick={() => setActiveToken(null)}
                    className="text-xs text-primary hover:text-primary/80 underline"
                  >
                    Clear selection
                  </button>
                </div>
                <p className="text-sm text-gray-500 mb-4">Live data from {activeToken ? 'Jupiter/CoinGecko' : '—'}</p>
                <TokenAnalyticsCard key={activeToken.mint} token={activeToken} />
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-gray-100 p-5 text-center h-full flex flex-col items-center justify-center">
                <Coins size={32} strokeWidth={2} className="text-gray-300 mb-3" />
                <p className="text-gray-500 text-sm">Click a token below to view its analytics</p>
              </div>
            )}
          </div>
        </div>

          <div className="mt-6 text-center text-xs text-gray-400">
            <p>Powered by Jupiter Aggregator & Flipeet Pay</p>
          </div>
        </div>
      </div>
    </div>
  )
}
