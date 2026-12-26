import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import { Connection, PublicKey } from '@solana/web3.js'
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
import { mapPrivyUser, isSolanaAddress, usePrivyChains } from '../lib/privy.tsx'
import { paySolanaPay } from '../lib/solanaPay'
import QrCode from '../components/QrCode'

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
  recipient: string
  network: string
  solanaPayUrl: string
  solanaPayReference: string
  vaAccountNumber: string
  vaBankName: string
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

export default function PublicInvoicePage() {
  const { reference } = useParams<{ reference: string }>()
  const { user: realPrivyUser, authenticated, login } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const walletAddress = isSolanaAddress(privyUser?.walletAddress) ? privyUser!.walletAddress! : ''
  const { signSolanaTransaction } = usePrivyChains()
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [verifyNote, setVerifyNote] = useState<string | null>(null)
  const [paying, setPaying] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)
  const [paySignature, setPaySignature] = useState<string | null>(null)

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
          `${env.zerospendUrl}/api/zerospend/merchant/invoice/${encodeURIComponent(reference)}${opts.verify ? '?verify=1' : ''}`
        )
        const json = await res.json().catch(() => ({}))
        if (!res.ok || !json?.invoice) {
          setError('We couldn’t find this invoice. Please check the link and try again.')
          stopPolling()
          return
        }
        const data = json.invoice as PublicInvoice
        setInvoice(data)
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
        setError('Couldn’t load this invoice. Please check your connection and try again.')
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

  const isPending = invoice?.status === 'pending'

  const payWithWallet = async () => {
    if (!invoice) return
    setPayError(null)
    if (!authenticated) {
      try { await login() } catch { setPayError('Sign in to pay with your wallet.') }
      return
    }
    if (!walletAddress) {
      setPayError('Your Solana wallet is still being prepared. Wait a moment and try again.')
      return
    }
    if (!invoice.recipient || !(Number(invoice.amountUsdc) > 0)) {
      setPayError('This invoice is missing Solana Pay details.')
      return
    }
    setPaying(true)
    setPaySignature(null)
    try {
      const connection = new Connection(env.rpcFastUrl, 'confirmed')
      const owner = new PublicKey(walletAddress)
      const { signature } = await paySolanaPay({
        connection,
        owner,
        recipient: invoice.recipient,
        amountUsdc: Number(invoice.amountUsdc),
        reference: invoice.solanaPayReference || null,
        signTransaction: signSolanaTransaction,
      })
      setPaySignature(signature)
      setVerifyNote('Payment sent — confirming on-chain…')
      window.setTimeout(() => { load({ verify: true }) }, 2500)
    } catch (e: any) {
      setPayError(e?.message || 'Payment failed. Please try again.')
    } finally {
      setPaying(false)
    }
  }

  return (
    <div className="min-h-screen w-full bg-white">
      <div className="w-full">
        {loading ? (
          <div className="w-full overflow-hidden animate-pulse" aria-busy="true">
            <div className="grid gap-8 lg:min-h-screen lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
              <div className="px-8 py-10 sm:px-12 lg:px-20 space-y-5">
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
              <div className="px-8 py-10 sm:px-12 border-t border-gray-100 lg:border-t-0 lg:border-l lg:px-8">
                <div className="mx-auto h-60 w-60 bg-gray-100" />
                <div className="mx-auto mt-5 h-12 w-full max-w-xs bg-gray-100" />
              </div>
            </div>
          </div>
        ) : error || !invoice ? (
          <div className="mx-auto max-w-sm py-16 text-center">
            <AlertCircle size={32} strokeWidth={1.5} className="mx-auto mb-3 text-gray-300" />
            <h1 className="text-base font-semibold text-gray-900">Invoice not found</h1>
            <p className="mt-1 text-sm text-gray-500">{error || 'This invoice link is invalid.'}</p>
          </div>
        ) : (
          <div className="w-full">
            <div className="grid w-full lg:min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
              {/* Summary */}
              <div className="flex flex-col justify-center px-8 py-7 sm:px-12 sm:py-9 lg:px-20 lg:py-10 xl:px-24">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {invoice.logoUrl ? (
                      <img src={invoice.logoUrl} alt="" className="h-12 w-12 object-cover shrink-0 border border-gray-100" />
                    ) : (
                      <div className="h-12 w-12 bg-green-800 text-white flex items-center justify-center shrink-0">
                        <Building2 size={21} strokeWidth={2} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-lg font-semibold text-gray-900 truncate">{invoice.businessName}</p>
                      {invoice.category && (
                        <p className="text-sm text-gray-400 truncate capitalize">{invoice.category.replace(/_/g, ' ')}</p>
                      )}
                    </div>
                  </div>
                  <StatusChip status={invoice.status} />
                </div>

                <div className="mt-8">
                  <p className="text-sm font-medium text-gray-400 uppercase tracking-wider">Amount due</p>
                  <p className="mt-2.5 text-[42px] sm:text-[54px] leading-none font-semibold tracking-tight text-gray-900 tabular-nums">
                    {formatNaira(invoice.amountNaira)}
                  </p>
                  <p className="mt-3 text-base text-gray-500">
                    {invoice.paymentMethod === 'usdc'
                      ? `$${Number(invoice.amountUsdc).toFixed(2)} USDC · Solana`
                      : 'Bank transfer · Naira'}
                  </p>
                </div>

                {invoice.description && (
                  <p className="mt-6 text-base text-gray-600 leading-relaxed">{invoice.description}</p>
                )}

                <div className="mt-6 pt-5 border-t border-gray-100 space-y-3 text-sm">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-gray-400 shrink-0">Reference</span>
                    <span className="font-mono text-[13px] text-gray-600 break-all text-right">{invoice.reference}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-gray-400">Issued</span>
                    <span className="text-gray-600">{formatDate(invoice.createdAt)}</span>
                  </div>
                  {(invoice.customerName || invoice.customerEmail) && (
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-gray-400 shrink-0">Billed to</span>
                      <span className="text-gray-600 text-right break-all">
                        {invoice.customerName || invoice.customerEmail}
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
                {isPending && invoice.paymentMethod === 'ngn' && (
                  <div className="mx-auto w-full max-w-[360px]">
                    <div className="text-center">
                      <p className="text-lg font-semibold text-gray-900">Pay by bank transfer</p>
                      <p className="mt-1 text-sm text-gray-500">Naira deposit</p>
                    </div>

                    <div className="mt-6 border-t border-gray-100 space-y-4 pt-5 text-sm">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-gray-400">Bank</span>
                        <span className="font-medium text-gray-900">{invoice.vaBankName || '—'}</span>
                      </div>
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-gray-400">Account number</p>
                          <p className="mt-1 font-mono text-lg font-semibold tracking-wide text-gray-900 break-all">
                            {invoice.vaAccountNumber || '—'}
                          </p>
                        </div>
                        <button
                          onClick={() => copyText('account', invoice.vaAccountNumber)}
                          title="Copy account number"
                          aria-label="Copy account number"
                          className="flex h-10 w-10 shrink-0 items-center justify-center border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 hover:text-black"
                        >
                          {copiedKey === 'account' ? <Check size={15} strokeWidth={2} className="text-green-700" /> : <Copy size={15} strokeWidth={2} />}
                        </button>
                      </div>
                    </div>

                    <p className="mt-4 text-xs leading-relaxed text-gray-400">
                      This account number was created only for this invoice. Send{' '}
                      <strong className="text-gray-600">exactly {formatNaira(invoice.amountNaira)}</strong> — deposits to this account settle this invoice only.
                    </p>

                    <div className="mt-6 pt-5 border-t border-gray-100 text-center">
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
                        {verifyNote || 'We check the transfer and confirm automatically once it lands.'}
                      </p>
                    </div>
                  </div>
                )}

                {isPending && invoice.paymentMethod === 'usdc' && (
                  <div className="mx-auto w-full max-w-[360px] text-center">
                    <p className="text-lg font-semibold text-gray-900">Pay with USDC</p>
                    <p className="mt-1 text-sm text-gray-500">Solana network</p>

                    {/* Embedded (Privy) wallet payment */}
                    <div className="mt-5">
                      <button
                        type="button"
                        onClick={payWithWallet}
                        disabled={paying || (authenticated && !walletAddress)}
                        className="inline-flex h-12 w-full items-center justify-center gap-2 bg-[#166534] text-base font-medium text-white transition-colors hover:bg-[#14532d] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {paying ? (
                          <Loader2 size={18} strokeWidth={2} className="animate-spin" />
                        ) : (
                          <Wallet size={18} strokeWidth={2} />
                        )}
                        {paying
                          ? 'Confirm payment in your wallet…'
                          : !authenticated
                            ? 'Sign in to pay with wallet'
                            : !walletAddress
                              ? 'Preparing wallet…'
                              : `Pay $${Number(invoice.amountUsdc).toFixed(2)} USDC with wallet`}
                      </button>
                      {payError && <p className="mt-2 text-xs text-red-500">{payError}</p>}
                      {paySignature && (
                        <p className="mt-2 break-all text-xs text-green-700">
                          Payment sent: {paySignature.slice(0, 16)}…
                        </p>
                      )}
                    </div>

                    {invoice.solanaPayUrl ? (
                      <>
                        <div className="relative my-5 flex items-center justify-center">
                          <span className="text-[11px] uppercase tracking-wider text-gray-400">or scan with any Solana wallet</span>
                        </div>
                        <div className="inline-flex">
                          <QrCode data={invoice.solanaPayUrl} size={228} />
                        </div>
                        <p className="mt-3 text-sm text-gray-500">Scan with any Solana wallet</p>

                        <a
                          href={invoice.solanaPayUrl}
                          className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 border border-[#166534] bg-white text-base font-medium text-[#166534] transition-colors hover:bg-green-50"
                        >
                          <Wallet size={18} strokeWidth={2} /> Open in wallet
                        </a>

                        <div className="mt-3 grid grid-cols-2 gap-3">
                          <button
                            onClick={() => copyText('solana-pay', invoice.solanaPayUrl)}
                            className="inline-flex h-11 items-center justify-center gap-2 border border-gray-200 bg-white text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50"
                          >
                            {copiedKey === 'solana-pay' ? <Check size={15} strokeWidth={2} className="text-green-700" /> : <Copy size={15} strokeWidth={2} />}
                            {copiedKey === 'solana-pay' ? 'Copied' : 'Copy link'}
                          </button>
                          <button
                            onClick={() => copyText('recipient', invoice.recipient)}
                            className="inline-flex h-11 items-center justify-center gap-2 border border-gray-200 bg-white text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50"
                          >
                            {copiedKey === 'recipient' ? <Check size={15} strokeWidth={2} className="text-green-700" /> : <Copy size={15} strokeWidth={2} />}
                            {copiedKey === 'recipient' ? 'Copied' : 'Copy wallet'}
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="mt-6 border-t border-gray-100 pt-5">
                          <p className="text-sm text-gray-500">
                            Send exactly <strong className="text-gray-700">${Number(invoice.amountUsdc).toFixed(2)} USDC</strong>
                            {invoice.network ? <> on <strong className="text-gray-700">{invoice.network}</strong></> : null} to:
                          </p>
                          <div className="mt-3 flex items-center gap-2">
                            <code className="flex-1 min-w-0 break-all font-mono text-xs text-gray-700 text-left">{invoice.address}</code>
                            <button
                              onClick={() => copyText('address', invoice.address)}
                              title="Copy payment address"
                              aria-label="Copy payment address"
                              className="flex h-10 w-10 shrink-0 items-center justify-center border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 hover:text-black"
                            >
                              {copiedKey === 'address' ? <Check size={15} strokeWidth={2} className="text-green-700" /> : <Copy size={15} strokeWidth={2} />}
                            </button>
                          </div>
                        </div>
                      </>
                    )}

                    <div className="mt-7 pt-6 border-t border-gray-100">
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
                )}

                {invoice.status === 'completed' && (
                  <div className="mx-auto w-full max-w-[340px] text-center">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center bg-green-100">
                      <CheckCircle size={34} strokeWidth={2} className="text-green-700" />
                    </div>
                    <p className="mt-5 text-xl font-semibold text-gray-900">Payment received</p>
                    <p className="mt-1.5 text-base text-gray-500">
                      {formatNaira(invoice.amountNaira)} · {invoice.paymentMethod === 'usdc' ? `$${Number(invoice.amountUsdc).toFixed(2)} USDC` : 'Bank transfer'}
                    </p>
                    {invoice.paidAt && (
                      <p className="mt-1 text-sm text-gray-400">Confirmed {formatDate(invoice.paidAt)}</p>
                    )}
                  </div>
                )}

                {invoice.status !== 'pending' && invoice.status !== 'completed' && (
                  <div className="mx-auto w-full max-w-[340px] text-center">
                    <AlertCircle size={34} strokeWidth={1.5} className="mx-auto text-gray-300" />
                    <p className="mt-3 text-lg font-semibold text-gray-900 capitalize">{invoice.status}</p>
                    <p className="mt-1 text-sm text-gray-500">This invoice is no longer payable.</p>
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
