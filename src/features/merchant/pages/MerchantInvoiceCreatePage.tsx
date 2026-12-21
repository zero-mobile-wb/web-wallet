import { useState } from 'react'
import { Link } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import { Loader2, CheckCircle, Copy, Check, AlertCircle, ArrowLeft } from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { mapPrivyUser } from '../../../lib/privy.tsx'
import { merchantApi } from '../services/merchantApi'
import type { Invoice } from '../types'

// Approximate rate used ONLY for the on-form preview. The exact USDC amount
// is calculated by ZeroSpend when the invoice is created.
const NGN_PER_USDC_APPROX = 1500

const QUICK_AMOUNTS = [1000, 5000, 10000, 50000]

function formatNaira(amount: number): string {
  return `₦${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
}

function formatUsdc(amount: number): string {
  return `$${Number(amount).toFixed(2)} USDC`
}

export default function MerchantInvoiceCreatePage() {
  const { account, refetchProfile } = useAuth()
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null

  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'usdc' | 'ngn'>('usdc')
  const [description, setDescription] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [createdInvoice, setCreatedInvoice] = useState<Invoice | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const parsedAmount = Number(amount.replace(/,/g, ''))
  const hasAmount = Number.isFinite(parsedAmount) && parsedAmount > 0
  const emailValid = !customerEmail.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())
  const isValid = hasAmount && emailValid

  const usdcPreview = hasAmount ? parsedAmount / NGN_PER_USDC_APPROX : 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!account?.token) {
      setError('You need to sign in again to create an invoice.')
      return
    }
    if (!hasAmount) {
      setError('Please enter the amount you are charging.')
      return
    }
    if (!emailValid) {
      setError('That email address doesn’t look right. Please check it or leave it blank.')
      return
    }

    setIsCreating(true)
    try {
      const metadata: Record<string, any> = {}
      if (description.trim()) metadata.description = description.trim()

      const res = await merchantApi.createInvoice(account.token, {
        amount: parsedAmount,
        paymentMethod,
        customerEmail: customerEmail.trim() || undefined,
        customerName: customerName.trim() || undefined,
        metadata,
        walletAddress: privyUser?.walletAddress || undefined,
      })
      setCreatedInvoice(res.invoice)
      refetchProfile().catch(() => {})
    } catch (e: any) {
      setError(e?.message || 'We couldn’t create the invoice. Please try again.')
    } finally {
      setIsCreating(false)
    }
  }

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text)
    setCopiedKey(key)
    window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 2000)
  }

  if (createdInvoice) {
    const isNgn = createdInvoice.paymentMethod === 'ngn'
    const pageUrl = `${window.location.origin}/invoice/${createdInvoice.reference}`

    return (
      <div className="px-4 md:px-6 py-10">
        <div className="max-w-xl mx-auto">
          <div className="text-center mb-6">
            <div className="w-12 h-12 bg-green-50 flex items-center justify-center mx-auto mb-3">
              <CheckCircle size={24} strokeWidth={2} className="text-green-700" />
            </div>
            <h1 className="text-2xl font-semibold text-black">Invoice ready</h1>
            <p className="text-sm text-gray-500 mt-1">Share this link with your customer to pay.</p>
          </div>

          <div className="border border-gray-200 bg-white p-6 space-y-5">
            <div className="text-center">
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wider">Customer pays</p>
              <p className="mt-1.5 text-3xl font-semibold tracking-tight text-black tabular-nums">
                {formatNaira(createdInvoice.nairaValue)}
              </p>
              <p className="mt-1 text-sm text-gray-500">
                {isNgn ? 'Bank transfer' : `≈ ${formatUsdc(createdInvoice.usdValue ?? createdInvoice.amount)} on Solana`}
              </p>
            </div>

            <div className="border-t border-gray-100 pt-5">
              <p className="text-sm font-medium text-gray-600 mb-2">Payment link</p>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate border border-gray-200 bg-gray-50 px-3 py-2.5 font-mono text-xs text-gray-700">
                  {pageUrl}
                </code>
                <button
                  onClick={() => copyText('page-link', pageUrl)}
                  className="inline-flex shrink-0 items-center gap-2 bg-green-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-green-900"
                >
                  {copiedKey === 'page-link' ? <Check size={15} strokeWidth={2} /> : <Copy size={15} strokeWidth={2} />}
                  {copiedKey === 'page-link' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="mt-3">
                <a
                  href={pageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-green-800 hover:underline"
                >
                  Open invoice page ↗
                </a>
              </div>
            </div>

            <div className="border-t border-gray-100 pt-4 flex items-center justify-between gap-4 text-xs text-gray-500">
              <span className="truncate">
                Ref <span className="font-mono text-gray-700">{createdInvoice.reference}</span>
              </span>
              {(createdInvoice.customerName || createdInvoice.customerEmail) && (
                <span className="truncate">{createdInvoice.customerName || createdInvoice.customerEmail}</span>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 mt-5">
            <Link
              to="/merchant/invoices"
              className="flex-1 py-2.5 bg-green-800 text-white text-sm font-medium text-center hover:bg-green-900 transition-colors"
            >
              View all invoices
            </Link>
            <Link
              to="/merchant/invoices/new"
              className="flex-1 py-2.5 border border-gray-200 text-black text-sm font-medium text-center hover:bg-gray-50 transition-colors"
            >
              Create another
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 md:px-6 py-6">
      <div className="max-w-2xl mx-auto">
        <div className="mb-8">
          <Link to="/merchant/invoices" className="inline-flex items-center gap-1 text-gray-500 hover:text-black mb-4 text-sm">
            <ArrowLeft size={18} strokeWidth={2} />
            Back to invoices
          </Link>
          <h1 className="text-2xl sm:text-3xl font-semibold text-black mb-2">Create invoice</h1>
          <p className="text-gray-500">Charge a customer in naira. They pay with USDC on Solana via Solana Pay or by bank transfer, and the money lands in your Zero balance.</p>
          <p className="text-xs text-gray-400 mt-2">Free plan: up to 20 invoices per account. Delete an invoice to free a slot.</p>
        </div>

        {/* How it works */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-6 text-center">
          {[
            { title: '1. Enter amount', text: 'In naira (₦)' },
            { title: '2. Share details', text: 'Send to customer' },
            { title: '3. Get paid', text: 'Money hits your balance' },
          ].map((step) => (
            <div key={step.title} className="bg-white border border-gray-200 rounded-xl px-2 py-3 sm:px-3 sm:py-4">
              <p className="text-xs sm:text-sm font-semibold text-black">{step.title}</p>
              <p className="text-[11px] sm:text-xs text-gray-500 mt-0.5">{step.text}</p>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-7 md:p-8 space-y-6">
          {/* Payment method */}
          <div>
            <span className="block text-sm font-medium text-gray-700 mb-2">How will your customer pay?</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentMethod('usdc')}
                className={`p-4 rounded-xl border-2 text-left transition-colors ${
                  paymentMethod === 'usdc' ? 'border-green-600 bg-green-50' : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <span className="block text-sm font-semibold text-black">USDC (Solana Pay)</span>
                <span className="block text-xs text-gray-500 mt-1">Customer pays digital dollars on Solana straight to your wallet</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('ngn')}
                className={`p-4 rounded-xl border-2 text-left transition-colors ${
                  paymentMethod === 'ngn' ? 'border-green-600 bg-green-50' : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <span className="block text-sm font-semibold text-black">Naira (bank transfer)</span>
                <span className="block text-xs text-gray-500 mt-1">A dedicated bank account number is created for this invoice</span>
              </button>
            </div>
          </div>

          {/* Amount */}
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
              {QUICK_AMOUNTS.map((q) => (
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
            {hasAmount && paymentMethod === 'usdc' && (
              <div className="mt-3 p-3 rounded-lg bg-green-50 border border-green-100 text-sm text-green-800">
                Your customer will pay <strong>{formatNaira(parsedAmount)}</strong>
                <span className="text-green-600"> (≈ {formatUsdc(usdcPreview)})</span>. The exact USDC amount is confirmed when you create the invoice.
              </div>
            )}
            {hasAmount && paymentMethod === 'ngn' && (
              <div className="mt-3 p-3 rounded-lg bg-green-50 border border-green-100 text-sm text-green-800">
                Your customer will transfer <strong>{formatNaira(parsedAmount)}</strong> to a dedicated account number created for this invoice.
                Send the <strong>exact amount</strong> — deposits to that account settle this invoice only.
              </div>
            )}
          </div>

          {/* Description */}
          <div>
            <label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-2">
              What is this payment for? <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <input
              id="description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Delivery of 2 bags of rice"
              className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-green-600/20 focus:border-green-600 outline-none"
            />
          </div>

          {/* Customer name */}
          <div>
            <label htmlFor="customerName" className="block text-sm font-medium text-gray-700 mb-2">
              Customer name <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <input
              id="customerName"
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Adaeze Okafor"
              className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-green-600/20 focus:border-green-600 outline-none"
            />
          </div>

          {/* Customer email */}
          <div>
            <label htmlFor="customerEmail" className="block text-sm font-medium text-gray-700 mb-2">
              Customer email <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <input
              id="customerEmail"
              type="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="e.g. adaeze@example.com"
              className={`w-full px-4 py-3 rounded-lg border outline-none focus:ring-2 ${
                customerEmail && !emailValid
                  ? 'border-red-300 focus:ring-red-100 focus:border-red-400'
                  : 'border-gray-200 focus:ring-green-600/20 focus:border-green-600'
              }`}
            />
            {customerEmail && !emailValid ? (
              <p className="text-xs text-red-600 mt-1">That email doesn’t look right — please check it.</p>
            ) : (
              <p className="text-xs text-gray-400 mt-1">We’ll use it to send the customer their payment receipt.</p>
            )}
          </div>

          {/* Error */}
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-100 flex items-center gap-2 text-red-700">
              <AlertCircle size={18} strokeWidth={2} className="shrink-0" />
              <span className="text-sm">{error}</span>
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={!isValid || isCreating}
            className="w-full py-3 rounded-lg font-medium text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed bg-green-600 hover:bg-green-700"
          >
            {isCreating ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 size={18} strokeWidth={2} className="animate-spin" />
                Creating your invoice…
              </span>
            ) : (
              'Create invoice'
            )}
          </button>

          <p className="text-center text-sm">
            <Link to="/merchant/invoices" className="text-gray-400 hover:text-black">
              Cancel
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}
