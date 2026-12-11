import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle, Clock, Copy, Check, Building2, Landmark, AlertCircle } from 'lucide-react'
import { env } from '../lib/env'

type PublicInvoice = {
  reference: string
  status: string
  paymentMethod: 'usdc' | 'ngn'
  amountNaira: number
  amountUsdc: number
  customerName: string
  customerEmail: string
  description: string
  businessName: string
  logoUrl: string
  category: string
  address: string
  network: string
  vaAccountNumber: string
  vaBankName: string
  createdAt: string
  paidAt: string | null
}

function formatNaira(amount: number): string {
  return `₦${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-NG', { day: '2-digit', month: 'short', year: 'numeric' })
}

export default function PublicInvoicePage() {
  const { reference } = useParams<{ reference: string }>()
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  useEffect(() => {
    if (!reference) return
    let cancelled = false

    const load = async () => {
      try {
        const res = await fetch(`${env.zerospendUrl}/api/zerospend/merchant/invoice/${encodeURIComponent(reference)}`)
        const json = await res.json().catch(() => ({}))
        if (cancelled) return
        if (!res.ok || !json?.invoice) {
          setError('We couldn’t find this invoice. Please check the link and try again.')
          return
        }
        setInvoice(json.invoice)
      } catch {
        if (!cancelled) setError('Couldn’t load this invoice. Please check your connection and try again.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    // While pending, poll so the page flips to "Paid" without a manual refresh.
    const timer = window.setInterval(() => {
      if (invoice && invoice.status !== 'pending') {
        window.clearInterval(timer)
        return
      }
      load()
    }, 8000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference])

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text)
    setCopiedKey(key)
    window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 2000)
  }

  const copyBtn = (key: string, text: string, label = 'Copy') => (
    <button
      onClick={() => copyText(key, text)}
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 shrink-0"
    >
      {copiedKey === key ? <Check size={15} strokeWidth={2} /> : <Copy size={15} strokeWidth={2} />}
      {copiedKey === key ? 'Copied' : label}
    </button>
  )

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-6 md:py-10">
      <div className="max-w-xl mx-auto">
        {loading ? (
          <div className="bg-white border border-gray-200 rounded-2xl p-6 md:p-8 animate-pulse" aria-busy="true">
            <div className="flex items-center gap-3 mb-8">
              <div className="w-12 h-12 rounded-xl bg-gray-100" />
              <div className="flex-1">
                <div className="h-5 w-40 bg-gray-100 rounded mb-2" />
                <div className="h-4 w-24 bg-gray-100 rounded" />
              </div>
              <div className="h-6 w-20 bg-gray-100 rounded-full" />
            </div>
            <div className="h-10 w-48 bg-gray-100 rounded mx-auto mb-8" />
            <div className="space-y-3 mb-8">
              <div className="h-4 w-full bg-gray-100 rounded" />
              <div className="h-4 w-2/3 bg-gray-100 rounded" />
              <div className="h-4 w-1/2 bg-gray-100 rounded" />
            </div>
            <div className="h-24 w-full bg-gray-100 rounded-xl" />
          </div>
        ) : error || !invoice ? (
          <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center">
            <AlertCircle size={40} strokeWidth={1.5} className="mx-auto mb-3 text-red-400" />
            <h1 className="text-lg font-bold text-black mb-2">Invoice not found</h1>
            <p className="text-sm text-gray-500">{error || 'This invoice link is invalid.'}</p>
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
            {/* Header */}
            <div className="px-6 md:px-8 py-6 border-b border-gray-100 flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {invoice.logoUrl ? (
                  <img src={invoice.logoUrl} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-green-600 text-white flex items-center justify-center shrink-0">
                    <Building2 size={22} strokeWidth={2} />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-bold text-black truncate">{invoice.businessName}</p>
                  {invoice.category && <p className="text-xs text-gray-400 truncate">{invoice.category}</p>}
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Invoice</p>
                <StatusBadge status={invoice.status} />
              </div>
            </div>

            <div className="px-6 md:px-8 py-6 space-y-6">
              {/* Amount */}
              <div className="text-center py-2">
                <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Amount due</p>
                <p className="text-4xl font-bold text-black">{formatNaira(invoice.amountNaira)}</p>
                <p className="text-gray-500 mt-1">
                  {invoice.paymentMethod === 'usdc'
                    ? `≈ $${Number(invoice.amountUsdc).toFixed(2)} USDC`
                    : 'Pay by bank transfer'}
                </p>
              </div>

              {/* Status banner */}
              {invoice.status === 'completed' ? (
                <div className="flex items-center gap-3 p-4 rounded-xl bg-green-50 border border-green-100">
                  <CheckCircle size={22} strokeWidth={2} className="text-green-600 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-green-800">Payment received — thank you!</p>
                    <p className="text-xs text-green-600">
                      Paid{invoice.paidAt ? ` on ${formatDate(invoice.paidAt)}` : ''}. This invoice is settled.
                    </p>
                  </div>
                </div>
              ) : invoice.status === 'pending' ? (
                <div className="flex items-center gap-3 p-4 rounded-xl bg-amber-50 border border-amber-100">
                  <Clock size={22} strokeWidth={2} className="text-amber-600 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-amber-800">Awaiting payment</p>
                    <p className="text-xs text-amber-600">This page updates automatically once payment lands.</p>
                  </div>
                </div>
              ) : null}

              {/* Details */}
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-400">Reference</dt>
                  <dd className="font-mono text-gray-900 break-all text-right">{invoice.reference}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-400">Issued</dt>
                  <dd className="text-gray-900">{formatDate(invoice.createdAt)}</dd>
                </div>
                {(invoice.customerName || invoice.customerEmail) && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-gray-400">Billed to</dt>
                    <dd className="text-gray-900 text-right">
                      {invoice.customerName}
                      {invoice.customerName && invoice.customerEmail && (
                        <span className="block text-xs text-gray-400">{invoice.customerEmail}</span>
                      )}
                      {!invoice.customerName && invoice.customerEmail}
                    </dd>
                  </div>
                )}
                {invoice.description && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-gray-400">For</dt>
                    <dd className="text-gray-900 text-right">{invoice.description}</dd>
                  </div>
                )}
              </dl>

              {/* Payment instructions (only while unpaid) */}
              {invoice.status === 'pending' && invoice.paymentMethod === 'ngn' && (
                <div className="p-4 rounded-xl bg-gray-50 border border-gray-100 space-y-3">
                  <p className="text-sm font-semibold text-black flex items-center gap-2">
                    <Landmark size={16} strokeWidth={2} className="text-green-600" /> Pay by bank transfer
                  </p>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-gray-500">Bank</span>
                    <span className="font-medium text-gray-900">{invoice.vaBankName || '—'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-gray-500">Account number</p>
                      <p className="font-mono font-semibold text-gray-900 break-all">{invoice.vaAccountNumber}</p>
                    </div>
                    {copyBtn('account', invoice.vaAccountNumber)}
                  </div>
                  <p className="text-xs text-gray-500">
                    Send <strong>exactly {formatNaira(invoice.amountNaira)}</strong> so we can match your payment to this invoice automatically.
                  </p>
                </div>
              )}

              {invoice.status === 'pending' && invoice.paymentMethod === 'usdc' && (
                <div className="p-4 rounded-xl bg-gray-50 border border-gray-100 space-y-3">
                  <p className="text-sm font-semibold text-black">Pay with USDC</p>
                  <p className="text-xs text-gray-500">
                    Send <strong>${Number(invoice.amountUsdc).toFixed(2)} USDC</strong>
                    {invoice.network ? <> on the <strong>{invoice.network}</strong> network</> : null} to:
                  </p>
                  <div className="flex items-start justify-between gap-3">
                    <code className="font-mono text-sm text-gray-900 break-all flex-1">{invoice.address}</code>
                    {copyBtn('address', invoice.address)}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 md:px-8 py-4 bg-gray-50 border-t border-gray-100 text-center">
              <p className="text-xs text-gray-400">Powered by <span className="font-semibold text-gray-600">Zero</span> · Ref {invoice.reference}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-700 mt-1">
        <CheckCircle size={12} strokeWidth={2} /> Paid
      </span>
    )
  }
  if (status === 'failed' || status === 'expired') {
    return <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700 mt-1 capitalize">{status}</span>
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 mt-1">
      <Clock size={12} strokeWidth={2} /> Pending
    </span>
  )
}
