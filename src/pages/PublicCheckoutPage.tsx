import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  CheckCircle,
  Copy,
  Check,
  Building2,
  AlertCircle,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react'
import { env } from '../lib/env'
import QrCode from '../components/QrCode'

type PublicCheckout = {
  reference: string
  status: string
  amountNaira: number
  amountUsdc: number
  customerName: string
  customerEmail: string
  memo: string
  businessName: string
  logoUrl: string
  category: string
  recipient: string
  address: string
  network: string
  solanaPayUrl: string
  solanaPayReference: string
  createdAt: string
  paidAt: string | null
  paidViaSignature?: string | null
}

function formatNaira(amount: number): string {
  return `₦${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-NG', { day: '2-digit', month: 'short', year: 'numeric' })
}

export default function PublicCheckoutPage() {
  const { reference } = useParams<{ reference: string }>()
  const [checkout, setCheckout] = useState<PublicCheckout | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [verifyNote, setVerifyNote] = useState<string | null>(null)

  const statusRef = useRef<string | null>(null)
  const timerRef = useRef<number | null>(null)

  const stopPolling = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const load = useCallback(
    async (opts: { showVerifying?: boolean; verify?: boolean } = {}) => {
      if (!reference) return
      if (opts.showVerifying) {
        setVerifying(true)
        setVerifyNote(null)
      }
      try {
        const res = await fetch(
          `${env.zerospendUrl}/api/zerospend/merchant/checkout/${encodeURIComponent(reference)}${opts.verify ? '?verify=1' : ''}`
        )
        const json = await res.json().catch(() => ({}))
        if (!res.ok || !json?.checkout) {
          setError('We couldn’t find this checkout. Please check the link and try again.')
          stopPolling()
          return
        }
        const data = json.checkout as PublicCheckout
        setCheckout(data)
        statusRef.current = data.status
        if (data.status !== 'pending') stopPolling()
        if (opts.showVerifying) {
          setVerifyNote(
            data.status === 'completed'
              ? 'Payment confirmed on-chain.'
              : 'No confirmed transaction found yet. If you just paid, wait a few seconds and check again.'
          )
        }
      } catch {
        setError('Couldn’t load this checkout. Please check your connection and try again.')
        if (opts.showVerifying) setVerifyNote('Could not reach the payment checker. Please try again.')
      } finally {
        setLoading(false)
        if (opts.showVerifying) setVerifying(false)
      }
    },
    [reference, stopPolling]
  )

  useEffect(() => {
    if (!reference) return
    statusRef.current = null
    load()
    timerRef.current = window.setInterval(() => {
      if (statusRef.current && statusRef.current !== 'pending') return
      load()
    }, 8000)
    return () => stopPolling()
  }, [reference, load, stopPolling])

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text)
    setCopiedKey(key)
    window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 2000)
  }

  const isPending = checkout?.status === 'pending'

  return (
    <div className="min-h-screen w-full bg-white">
      <div className="w-full">
        {loading ? (
          <div className="w-full overflow-hidden animate-pulse" aria-busy="true">
            <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:items-center">
              <div className="space-y-5">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 bg-gray-100" />
                  <div className="h-4 w-44 bg-gray-100" />
                </div>
                <div className="h-3 w-20 bg-gray-100" />
                <div className="h-12 w-56 bg-gray-100" />
                <div className="h-4 w-36 bg-gray-100" />
                <div className="pt-4 space-y-2">
                  <div className="h-3 w-full bg-gray-100" />
                  <div className="h-3 w-2/3 bg-gray-100" />
                </div>
              </div>
              <div className="pt-8 lg:pt-0 lg:pl-16">
                <div className="mx-auto h-60 w-60 bg-gray-100" />
                <div className="mx-auto mt-5 h-12 w-full max-w-xs bg-gray-100" />
              </div>
            </div>
          </div>
        ) : error || !checkout ? (
          <div className="mx-auto max-w-sm py-16 text-center">
            <AlertCircle size={32} strokeWidth={1.5} className="mx-auto mb-3 text-gray-300" />
            <h1 className="text-base font-semibold text-gray-900">Checkout not found</h1>
            <p className="mt-1 text-sm text-gray-500">{error || 'This checkout link is invalid.'}</p>
          </div>
        ) : (
          <div className="w-full">
            <div className="grid w-full lg:min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
              {/* Summary */}
              <div className="flex flex-col justify-center px-8 py-7 sm:px-12 sm:py-9 lg:px-20 lg:py-10 xl:px-24">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {checkout.logoUrl ? (
                      <img src={checkout.logoUrl} alt="" className="h-12 w-12 object-cover shrink-0 border border-gray-100" />
                    ) : (
                      <div className="h-12 w-12 bg-green-800 text-white flex items-center justify-center shrink-0">
                        <Building2 size={21} strokeWidth={2} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-lg font-semibold text-gray-900 truncate">{checkout.businessName}</p>
                      {checkout.category && (
                        <p className="text-sm text-gray-400 truncate capitalize">{checkout.category.replace(/_/g, ' ')}</p>
                      )}
                    </div>
                  </div>
                  <StatusChip status={checkout.status} />
                </div>

                <div className="mt-8">
                  <p className="text-sm font-medium text-gray-400 uppercase tracking-wider">Amount due</p>
                  <p className="mt-2.5 text-[42px] sm:text-[54px] leading-none font-semibold tracking-tight text-gray-900 tabular-nums">
                    {formatNaira(checkout.amountNaira)}
                  </p>
                  <p className="mt-3 text-base text-gray-500">
                    ${Number(checkout.amountUsdc).toFixed(2)} USDC · Solana
                  </p>
                </div>

                {checkout.memo && (
                  <p className="mt-6 text-base text-gray-600 leading-relaxed">{checkout.memo}</p>
                )}

                <div className="mt-6 pt-5 border-t border-gray-100 space-y-3 text-sm">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-gray-400 shrink-0">Reference</span>
                    <span className="font-mono text-[13px] text-gray-600 break-all text-right">{checkout.reference}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-gray-400">Issued</span>
                    <span className="text-gray-600">{formatDate(checkout.createdAt)}</span>
                  </div>
                  {(checkout.customerName || checkout.customerEmail) && (
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-gray-400 shrink-0">Billed to</span>
                      <span className="text-gray-600 text-right break-all">
                        {checkout.customerName || checkout.customerEmail}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-8 flex items-center gap-2 text-xs text-gray-400">
                  <ShieldCheck size={14} strokeWidth={2} className="text-green-700" />
                  Secure payment · Powered by Zero
                </div>
              </div>

              {/* Payment */}
              <div className="border-t border-gray-100 px-5 py-8 sm:px-8 sm:py-10 lg:border-t-0 lg:border-l lg:border-gray-100 lg:px-8 lg:py-8 flex flex-col justify-center">
                {isPending && checkout.solanaPayUrl ? (
                  <div className="mx-auto w-full max-w-[360px] text-center">
                    <p className="text-lg font-semibold text-gray-900">Pay with USDC</p>
                    <p className="mt-1 text-sm text-gray-500">Solana network</p>

                    <div className="mt-6 inline-flex">
                      <QrCode data={checkout.solanaPayUrl} size={228} />
                    </div>
                    <p className="mt-3 text-sm text-gray-500">Scan with any Solana wallet</p>

                    <a
                      href={checkout.solanaPayUrl}
                      className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 bg-[#166534] text-base font-medium text-white transition-colors hover:bg-[#14532d]"
                    >
                      <Wallet size={18} strokeWidth={2} /> Open in wallet
                    </a>

                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <button
                        onClick={() => copyText('link', checkout.solanaPayUrl)}
                        className="inline-flex h-11 items-center justify-center gap-2 border border-gray-200 bg-white text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50"
                      >
                        {copiedKey === 'link' ? <Check size={15} strokeWidth={2} className="text-green-700" /> : <Copy size={15} strokeWidth={2} />}
                        {copiedKey === 'link' ? 'Copied' : 'Copy link'}
                      </button>
                      <button
                        onClick={() => copyText('wallet', checkout.recipient)}
                        className="inline-flex h-11 items-center justify-center gap-2 border border-gray-200 bg-white text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50"
                      >
                        {copiedKey === 'wallet' ? <Check size={15} strokeWidth={2} className="text-green-700" /> : <Copy size={15} strokeWidth={2} />}
                        {copiedKey === 'wallet' ? 'Copied' : 'Copy wallet'}
                      </button>
                    </div>

                    <div className="mt-7 pt-6 border-t border-gray-200/70">
                      <button
                        onClick={() => load({ showVerifying: true, verify: true })}
                        disabled={verifying}
                        className="inline-flex items-center justify-center gap-2 text-sm font-medium text-[#166534] hover:underline disabled:opacity-60 disabled:cursor-wait"
                      >
                        {verifying ? (
                          <>
                            <Loader2 size={15} strokeWidth={2} className="animate-spin" />
                            Verifying payment…
                          </>
                        ) : (
                          <>
                            <RefreshCw size={15} strokeWidth={2} />
                            I’ve paid — verify
                          </>
                        )}
                      </button>
                      <p className="mt-2 text-xs leading-relaxed text-gray-400">
                        {verifyNote || 'We check the blockchain and confirm automatically once the payment lands.'}
                      </p>
                    </div>
                  </div>
                ) : checkout.status === 'completed' ? (
                  <div className="mx-auto w-full max-w-[340px] text-center">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center bg-green-100">
                      <CheckCircle size={34} strokeWidth={2} className="text-green-700" />
                    </div>
                    <p className="mt-5 text-xl font-semibold text-gray-900">Payment received</p>
                    <p className="mt-1.5 text-base text-gray-500">
                      {formatNaira(checkout.amountNaira)} · ${Number(checkout.amountUsdc).toFixed(2)} USDC
                    </p>
                    {checkout.paidAt && (
                      <p className="mt-1 text-sm text-gray-400">Confirmed {formatDate(checkout.paidAt)}</p>
                    )}
                  </div>
                ) : (
                  <div className="mx-auto w-full max-w-[340px] text-center">
                    <AlertCircle size={34} strokeWidth={1.5} className="mx-auto text-gray-300" />
                    <p className="mt-3 text-lg font-semibold text-gray-900 capitalize">{checkout.status}</p>
                    <p className="mt-1 text-sm text-gray-500">This checkout is no longer payable.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function StatusChip({ status }: { status: string }) {
  if (status === 'completed') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 border border-green-100 bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700">
        <span className="h-1.5 w-1.5 bg-green-600" /> Paid
      </span>
    )
  }
  if (status === 'failed' || status === 'expired') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 border border-red-100 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 capitalize">
        <span className="h-1.5 w-1.5 bg-red-500" /> {status}
      </span>
    )
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 border border-amber-100 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
      <span className="h-1.5 w-1.5 bg-amber-500" /> Awaiting payment
    </span>
  )
}
