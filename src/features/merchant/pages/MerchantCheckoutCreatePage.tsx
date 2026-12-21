import { useState } from 'react'
import { Link } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import { Loader2, Check, Copy, CreditCard, ExternalLink, AlertCircle, ArrowLeft } from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { mapPrivyUser } from '../../../lib/privy.tsx'
import { merchantApi } from '../services/merchantApi'
import type { Checkout } from '../types'

function formatNaira(amount: number): string {
  return `₦${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
}

// Customer pays USDC on Solana via Solana Pay; amounts below ~$1 (₦1,500)
// round down to 0 USDC so block them here.
const MIN_NGN = 1500
const NGN_PER_USDC_APPROX = 1500
const QUICK_AMOUNTS = [1000, 5000, 10000, 50000]

export default function MerchantCheckoutCreatePage() {
  const { account, refetchProfile } = useAuth()
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null

  const [amount, setAmount] = useState('')
  const [email, setEmail] = useState('')
  const [memo, setMemo] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [createdCheckout, setCreatedCheckout] = useState<Checkout | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const parsedAmount = Number(amount.replace(/,/g, ''))
  const belowMinimum = parsedAmount > 0 && parsedAmount < MIN_NGN
  const emailValid = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const isValid = parsedAmount >= MIN_NGN && emailValid

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text)
    setCopiedKey(key)
    window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 2000)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!account?.token) {
      setError('You need to sign in again to create a checkout.')
      return
    }
    if (belowMinimum) {
      setError(`Minimum amount is ${formatNaira(MIN_NGN)} (≈ $1).`)
      return
    }
    if (!emailValid) {
      setError('That email doesn’t look right — please check it or leave it blank.')
      return
    }

    setIsCreating(true)
    try {
      const res = await merchantApi.createCheckout(account.token, {
        amount: parsedAmount,
        currency: 'NGN',
        email: email.trim() || undefined,
        memo: memo.trim() || `Payment to ${account.merchantProfile?.businessName || 'Merchant'}`,
        walletAddress: privyUser?.walletAddress || account.walletAddress || undefined,
      })
      setCreatedCheckout(res.checkout)
      refetchProfile().catch(() => {})
    } catch (e: any) {
      setError(e?.message || 'We couldn’t create the checkout. Please try again.')
    } finally {
      setIsCreating(false)
    }
  }

  if (createdCheckout) {
    const usdcApprox = createdCheckout.amountUsdc
      ? Number(createdCheckout.amountUsdc)
      : createdCheckout.usdValue
        ? Number(createdCheckout.usdValue)
        : Number(createdCheckout.amount) / NGN_PER_USDC_APPROX
    const checkoutLink = `${window.location.origin}/checkout/${createdCheckout.reference}`

    return (
      <div className="px-4 md:px-6 py-6">
        <div className="max-w-2xl mx-auto">
          <div className="text-center mb-8">
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <CreditCard size={32} strokeWidth={2} className="text-green-600" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-black mb-2">Checkout ready</h1>
            <p className="text-gray-500">Send this link to your customer to pay with USDC on Solana.</p>
          </div>

          <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-7 md:p-8 space-y-6">
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-100 text-center">
              <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Customer pays</p>
              <p className="text-3xl font-bold text-black">{formatNaira(createdCheckout.amount)}</p>
              <p className="text-gray-500 mt-1">${usdcApprox.toFixed(2)} USDC · Solana Pay</p>
            </div>

            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Payment link</p>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate font-mono text-sm text-gray-900 bg-gray-50 px-3 py-2.5 rounded-lg border border-gray-200">
                  {checkoutLink}
                </code>
                <button
                  onClick={() => copyText('link', checkoutLink)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 shrink-0"
                >
                  {copiedKey === 'link' ? <Check size={16} strokeWidth={2} /> : <Copy size={16} strokeWidth={2} />}
                  {copiedKey === 'link' ? 'Copied' : 'Copy link'}
                </button>
              </div>
              <a
                href={`/checkout/${createdCheckout.reference}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-green-600 hover:underline mt-3"
              >
                <ExternalLink size={14} strokeWidth={2} /> Open the payment page
              </a>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
                <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Reference</p>
                <p className="font-mono text-sm text-gray-900 truncate">{createdCheckout.reference}</p>
              </div>
              <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
                <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Customer</p>
                <p className="text-sm font-medium text-gray-900">{createdCheckout.customerEmail || '—'}</p>
                {createdCheckout.memo && <p className="text-sm text-gray-500">{createdCheckout.memo}</p>}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-gray-100">
              <Link
                to="/merchant/checkouts"
                className="flex-1 py-3 rounded-lg bg-green-600 text-white font-medium text-center hover:bg-green-700 transition-colors"
              >
                View all checkouts
              </Link>
              <Link
                to="/merchant/checkouts/new"
                className="flex-1 py-3 rounded-lg border border-gray-200 text-black font-medium text-center hover:bg-gray-50 transition-colors"
              >
                Create another
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 md:px-6 py-6">
      <div className="max-w-2xl mx-auto">
        <div className="mb-8">
          <Link to="/merchant/checkouts" className="inline-flex items-center gap-1 text-gray-500 hover:text-black mb-4 text-sm">
            <ArrowLeft size={18} strokeWidth={2} />
            Back to checkouts
          </Link>
          <h1 className="text-2xl sm:text-3xl font-semibold text-black mb-2">Create checkout</h1>
          <p className="text-gray-500">Share a Solana Pay link. Your customer pays USDC on Solana straight to your wallet.</p>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-6 text-center">
          {[
            { title: '1. Enter amount', text: 'In naira (₦)' },
            { title: '2. Share link', text: 'Send to customer' },
            { title: '3. Get paid', text: 'USDC lands in your wallet' },
          ].map((step) => (
            <div key={step.title} className="bg-white border border-gray-200 rounded-xl px-2 py-3 sm:px-3 sm:py-4">
              <p className="text-xs sm:text-sm font-semibold text-black">{step.title}</p>
              <p className="text-[11px] sm:text-xs text-gray-500 mt-0.5">{step.text}</p>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-7 md:p-8 space-y-6">
          <div>
            <label htmlFor="amount" className="block text-sm font-medium text-gray-700 mb-2">
              How much are you charging? <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-lg">₦</span>
              <input
                id="amount"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
                placeholder="5,000"
                className="w-full pl-8 pr-4 py-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-green-600/20 focus:border-green-600 outline-none text-lg"
                required
              />
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
              {QUICK_AMOUNTS.filter((q) => q >= MIN_NGN).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setAmount(String(q))}
                  className={`px-3 py-1.5 rounded-full border text-sm font-medium transition-colors ${
                    parsedAmount === q
                      ? 'bg-green-600 border-green-600 text-white'
                      : 'border-gray-200 text-gray-600 hover:border-green-600 hover:text-green-700'
                  }`}
                >
                  ₦{q.toLocaleString()}
                </button>
              ))}
            </div>
            {belowMinimum ? (
              <p className="text-xs text-red-600 mt-2">
                Minimum is {formatNaira(MIN_NGN)} (≈ $1).
              </p>
            ) : parsedAmount > 0 ? (
              <div className="mt-3 p-3 rounded-lg bg-green-50 border border-green-100 text-sm text-green-800">
                Your customer pays <strong>{formatNaira(parsedAmount)}</strong>
                <span className="text-green-600"> (≈ ${(parsedAmount / NGN_PER_USDC_APPROX).toFixed(2)} USDC)</span>.
              </div>
            ) : null}
          </div>

          <div>
            <label htmlFor="memo" className="block text-sm font-medium text-gray-700 mb-2">
              What is this payment for? <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <input
              id="memo"
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="e.g. Payment for order #123"
              className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-green-600/20 focus:border-green-600 outline-none"
            />
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
              Customer email <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. adaeze@example.com"
              className={`w-full px-4 py-3 rounded-lg border outline-none focus:ring-2 ${
                email && !emailValid
                  ? 'border-red-300 focus:ring-red-100 focus:border-red-400'
                  : 'border-gray-200 focus:ring-green-600/20 focus:border-green-600'
              }`}
            />
            {email && !emailValid ? (
              <p className="text-xs text-red-600 mt-1">That email doesn’t look right — please check it.</p>
            ) : (
              <p className="text-xs text-gray-400 mt-1">We’ll attach it to this checkout for your records.</p>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-100 flex items-center gap-2 text-red-700">
              <AlertCircle size={18} strokeWidth={2} className="shrink-0" />
              <span className="text-sm">{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!isValid || isCreating}
            className="w-full py-3 rounded-lg font-medium text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed bg-green-600 hover:bg-green-700"
          >
            {isCreating ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 size={18} strokeWidth={2} className="animate-spin" />
                Creating your checkout…
              </span>
            ) : (
              'Create checkout'
            )}
          </button>

          <p className="text-center text-sm">
            <Link to="/merchant/checkouts" className="text-gray-400 hover:text-black">
              Cancel
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}
