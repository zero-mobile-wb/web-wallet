import { useState } from 'react'
import { Link } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import { Loader2, CheckCircle, Copy, Check, QrCode, AlertCircle, ArrowLeft, Info } from 'lucide-react'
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
  const { account } = useAuth()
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
    const networkName = createdInvoice.network === 'solana' ? 'Solana' : createdInvoice.network
    const instructions = isNgn
      ? [
          `Please pay ${formatNaira(createdInvoice.nairaValue)} by bank transfer:`,
          `Bank: ${createdInvoice.vaBankName || 'Your bank'}`,
          `Account number: ${createdInvoice.vaAccountNumber}`,
          `Amount: ${formatNaira(createdInvoice.nairaValue)} (send the exact amount)`,
          `Reference: ${createdInvoice.reference}`,
        ].join('\n')
      : [
          `Please pay ${formatNaira(createdInvoice.nairaValue)} (about ${formatUsdc(createdInvoice.amount)})`,
          `Send USDC on the ${networkName} network to this address:`,
          createdInvoice.address,
          `Reference: ${createdInvoice.reference}`,
        ].join('\n')

    return (
      <div className="px-4 md:px-6 py-6">
        <div className="max-w-2xl mx-auto">
          <div className="text-center mb-8">
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle size={32} strokeWidth={2} className="text-green-600" />
            </div>
            <h1 className="text-3xl font-bold text-black mb-2">Invoice ready</h1>
            <p className="text-gray-500">Send the payment details below to your customer.</p>
          </div>

          <div className="bg-white border border-gray-200 rounded-2xl p-6 md:p-8 space-y-6">
            {/* Amount */}
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-100 text-center">
              <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Customer pays</p>
              <p className="text-3xl font-bold text-black">{formatNaira(createdInvoice.nairaValue)}</p>
              <p className="text-gray-500 mt-1">{isNgn ? 'Bank transfer (naira)' : `≈ ${formatUsdc(createdInvoice.amount)}`}</p>
            </div>

            {/* What to tell the customer */}
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Message to send your customer</p>
              <pre className="whitespace-pre-wrap break-words text-sm text-gray-800 bg-gray-50 border border-gray-100 rounded-xl p-4 font-sans">
                {instructions}
              </pre>
              <button
                onClick={() => copyText('instructions', instructions)}
                className="mt-3 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 transition-colors"
              >
                {copiedKey === 'instructions' ? <Check size={16} strokeWidth={2} /> : <Copy size={16} strokeWidth={2} />}
                {copiedKey === 'instructions' ? 'Copied' : 'Copy message'}
              </button>
            </div>

            {/* Payment details */}
            {isNgn ? (
              <div>
                <p className="text-sm font-medium text-gray-700 mb-2">Bank transfer details</p>
                <div className="space-y-3 p-4 rounded-xl bg-gray-50 border border-gray-100">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-gray-500">Bank</span>
                    <span className="text-sm font-medium text-gray-900">{createdInvoice.vaBankName || '—'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-gray-500">Account number</span>
                    <span className="flex items-center gap-2">
                      <code className="font-mono text-sm font-semibold text-gray-900">{createdInvoice.vaAccountNumber}</code>
                      <button
                        onClick={() => copyText('account', createdInvoice.vaAccountNumber || '')}
                        className="w-8 h-8 shrink-0 rounded-lg bg-green-600 text-white hover:bg-green-700 flex items-center justify-center"
                        title="Copy account number"
                      >
                        {copiedKey === 'account' ? <Check size={14} strokeWidth={2} /> : <Copy size={14} strokeWidth={2} />}
                      </button>
                    </span>
                  </div>
                </div>
                <p className="text-xs text-gray-500 mt-2 flex items-start gap-1.5">
                  <Info size={14} strokeWidth={2} className="shrink-0 mt-0.5 text-gray-400" />
                  <span>This is your existing Zero naira account — no new account was created. Ask your customer to send <strong>exactly {formatNaira(createdInvoice.nairaValue)}</strong>: we match the transfer to this invoice automatically as soon as it lands.</span>
                </p>
              </div>
            ) : (
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Payment address</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono text-sm text-gray-900 bg-gray-50 px-3 py-2.5 rounded-lg border border-gray-200 break-all">
                  {createdInvoice.address}
                </code>
                <button
                  onClick={() => copyText('address', createdInvoice.address!)}
                  className="w-10 h-10 shrink-0 rounded-lg bg-green-600 text-white hover:bg-green-700 flex items-center justify-center"
                  title="Copy payment address"
                >
                  {copiedKey === 'address' ? <Check size={18} strokeWidth={2} /> : <Copy size={18} strokeWidth={2} />}
                </button>
              </div>
              <p className="text-xs text-gray-500 mt-2 flex items-start gap-1.5">
                <Info size={14} strokeWidth={2} className="shrink-0 mt-0.5 text-gray-400" />
                <span>Your customer pays with <strong>USDC</strong> (a digital dollar) on the <strong>{networkName}</strong> network. Once payment arrives, the ₦{Number(createdInvoice.nairaValue).toLocaleString()} will show in your balance.</span>
              </p>
            </div>
            )}

            {/* QR Code placeholder (USDC only) */}
            {!isNgn && (
            <div className="flex flex-col items-center gap-2">
              <div className="w-40 h-40 rounded-xl border border-gray-200 bg-white flex items-center justify-center">
                <QrCode size={48} strokeWidth={1.5} className="text-gray-300" />
              </div>
              <p className="text-sm text-gray-500">Customers can scan this code to pay</p>
            </div>
            )}

            {/* Reference + customer */}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
                <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Reference</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 font-mono text-sm text-gray-900 truncate">{createdInvoice.reference}</code>
                  <button
                    onClick={() => copyText('reference', createdInvoice.reference)}
                    className="w-8 h-8 shrink-0 rounded-lg hover:bg-gray-200 flex items-center justify-center text-gray-500 hover:text-black"
                    title="Copy reference"
                  >
                    {copiedKey === 'reference' ? <Check size={14} strokeWidth={2} /> : <Copy size={14} strokeWidth={2} />}
                  </button>
                </div>
              </div>
              {(createdInvoice.customerName || createdInvoice.customerEmail) && (
                <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
                  <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Customer</p>
                  {createdInvoice.customerName && (
                    <p className="text-sm font-medium text-gray-900">{createdInvoice.customerName}</p>
                  )}
                  {createdInvoice.customerEmail && (
                    <p className="text-sm text-gray-500">{createdInvoice.customerEmail}</p>
                  )}
                </div>
              )}
            </div>

            {/* Shareable invoice page */}
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Invoice page link — send this to your customer</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono text-sm text-gray-900 bg-gray-50 px-3 py-2.5 rounded-lg border border-gray-200 truncate">
                  {`${window.location.origin}/invoice/${createdInvoice.reference}`}
                </code>
                <button
                  onClick={() => copyText('page-link', `${window.location.origin}/invoice/${createdInvoice.reference}`)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 shrink-0"
                >
                  {copiedKey === 'page-link' ? <Check size={16} strokeWidth={2} /> : <Copy size={16} strokeWidth={2} />}
                  {copiedKey === 'page-link' ? 'Copied' : 'Copy link'}
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-2">Your customer sees the amount, payment details, and live status (Pending → Paid) on this page.</p>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-gray-100">
              <Link
                to="/merchant/invoices"
                className="flex-1 py-3 rounded-lg bg-green-600 text-white font-medium text-center hover:bg-green-700 transition-colors"
              >
                View all invoices
              </Link>
              <Link
                to="/merchant/invoices/new"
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
          <Link to="/merchant/invoices" className="inline-flex items-center gap-1 text-gray-500 hover:text-black mb-4 text-sm">
            <ArrowLeft size={18} strokeWidth={2} />
            Back to invoices
          </Link>
          <h1 className="text-3xl font-bold text-black mb-2">Create invoice</h1>
          <p className="text-gray-500">Charge a customer in naira. They pay with USDC or by bank transfer, and the money lands in your Zero balance.</p>
        </div>

        {/* How it works */}
        <div className="grid grid-cols-3 gap-3 mb-6 text-center">
          {[
            { title: '1. Enter amount', text: 'In naira (₦)' },
            { title: '2. Share details', text: 'Send to customer' },
            { title: '3. Get paid', text: 'Money hits your balance' },
          ].map((step) => (
            <div key={step.title} className="bg-white border border-gray-200 rounded-xl px-3 py-4">
              <p className="text-sm font-semibold text-black">{step.title}</p>
              <p className="text-xs text-gray-500 mt-0.5">{step.text}</p>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-2xl p-6 md:p-8 space-y-6">
          {/* Payment method */}
          <div>
            <span className="block text-sm font-medium text-gray-700 mb-2">How will your customer pay?</span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentMethod('usdc')}
                className={`p-4 rounded-xl border-2 text-left transition-colors ${
                  paymentMethod === 'usdc' ? 'border-green-600 bg-green-50' : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <span className="block text-sm font-semibold text-black">USDC (crypto)</span>
                <span className="block text-xs text-gray-500 mt-1">Customer sends digital dollars to a payment address</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('ngn')}
                className={`p-4 rounded-xl border-2 text-left transition-colors ${
                  paymentMethod === 'ngn' ? 'border-green-600 bg-green-50' : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <span className="block text-sm font-semibold text-black">Naira (bank transfer)</span>
                <span className="block text-xs text-gray-500 mt-1">Customer transfers to your existing Zero naira account</span>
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
                Your customer will transfer <strong>{formatNaira(parsedAmount)}</strong> to your Zero naira account.
                Send the <strong>exact amount</strong> — we match the transfer to this invoice automatically when it lands.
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
