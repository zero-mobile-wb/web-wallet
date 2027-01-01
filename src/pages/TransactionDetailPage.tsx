import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  Printer,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { mapPrivyUser, isSolanaAddress } from '../lib/privy.tsx'
import { zerospendApi } from '../services/zerospend'
import { solanaApi } from '../services/solana'
import SquareMorphLoader from '../components/SquareMorphLoader'
import zeroLogo from '../assets/zero-logo.png'
import StablecoinLogo, { type Stablecoin } from '../components/StablecoinLogo'
import {
  type UnifiedTx,
  serverTxToUnified,
  vaTxToUnified,
  onchainToUnified,
  mergeUnified,
  statusDotClass,
  statusLabel,
  statusPillClass,
} from '../lib/transactionRows'

const DETAIL_LABELS: Record<string, string> = {
  bankName: 'Bank Name',
  accountNumber: 'Account Number',
  accountName: 'Account Name',
  bankCode: 'Bank Code',
  provider: 'Provider',
  network: 'Network',
  phone: 'Phone Number',
  bundle: 'Bundle',
  rate: 'Exchange Rate',
  assetAmount: 'Asset Amount',
  assetNetwork: 'Asset Network',
  assetCurrency: 'Asset Currency',
  fiatAmount: 'Fiat Amount',
  fiatCurrency: 'Fiat Currency',
  fee: 'Fee',
  feeCurrency: 'Fee Currency',
  ngnAmount: 'Amount (NGN)',
  usdcAmount: 'Amount (USDC)',
  feeUsdc: 'Fee (USDC)',
  totalUsdc: 'Total (USDC)',
  feeAmount: 'ZeroSpend fee',
  feeAsset: 'Fee asset',
  totalAmount: 'Total stablecoin',
  depositAddress: 'Deposit Address',
  flutterwaveReference: 'Provider Reference',
  flutterwaveStatus: 'Provider Status',
  expiresAt: 'Expires At',
  providerTransactionId: 'Provider Transaction ID',
  ledgerTransactionId: 'Ledger Transaction ID',
  type: 'Entry Type',
}

const DETAIL_ORDER = [
  'type',
  'bankName',
  'accountName',
  'accountNumber',
  'bankCode',
  'network',
  'phone',
  'bundle',
  'rate',
  'assetAmount',
  'assetCurrency',
  'assetNetwork',
  'fiatAmount',
  'fiatCurrency',
  'ngnAmount',
  'usdcAmount',
  'fee',
  'feeCurrency',
  'feeUsdc',
  'totalUsdc',
  'feeAmount',
  'feeAsset',
  'totalAmount',
  'provider',
  'flutterwaveReference',
  'flutterwaveStatus',
  'depositAddress',
  'providerTransactionId',
  'ledgerTransactionId',
  'expiresAt',
]

function detailLabel(key: string): string {
  return (
    DETAIL_LABELS[key] ||
    key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
  )
}

function formatValue(value: any): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') {
    return Number.isFinite(value)
      ? value.toLocaleString(undefined, { maximumFractionDigits: 6 })
      : String(value)
  }
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
      const d = new Date(value)
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      }
    }
    return value
  }
  if (Array.isArray(value)) return value.map(formatValue).join(', ')
  return JSON.stringify(value)
}

function formatDateTime(iso: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function sourceLabel(source?: UnifiedTx['source']): string | null {
  if (source === 'server') return 'ZeroSpend Ledger'
  if (source === 'va') return 'Bitnob Virtual Account'
  if (source === 'onchain') return 'Solana Mainnet'
  return null
}

export default function TransactionDetailPage() {
  const { reference } = useParams<{ reference: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const { token, account } = useAuth()
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const address = isSolanaAddress(privyUser?.walletAddress)
    ? privyUser!.walletAddress!
    : isSolanaAddress(account?.walletAddress)
      ? account!.walletAddress!
      : ''

  const decodedRef = reference
    ? (() => {
        try {
          return decodeURIComponent(reference)
        } catch {
          return reference
        }
      })()
    : ''

  const navState = (location.state as { tx?: UnifiedTx; from?: string } | null) || null
  const initialTx = navState?.tx && navState.tx.reference === decodedRef ? navState.tx : null

  const [tx, setTx] = useState<UnifiedTx | null>(initialTx)
  const [loading, setLoading] = useState(!initialTx)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      if (!decodedRef) {
        setLoading(false)
        return
      }
      if (!token && !address) {
        setLoading(false)
        return
      }
      if (!initialTx) setLoading(true)
      try {
        const [serverTxs, vaTxs, onchain] = await Promise.all([
          token
            ? zerospendApi.transactions(token, 200).catch(() => [] as any[])
            : Promise.resolve([] as any[]),
          token
            ? zerospendApi.vaTransactions(token, 100).catch(() => [] as any[])
            : Promise.resolve([] as any[]),
          address
            ? solanaApi.getRecentActivity(address, 100).catch(() => [] as any[])
            : Promise.resolve([] as any[]),
        ])
        if (cancelled) return
        const all = mergeUnified(
          (serverTxs as any[]).map(serverTxToUnified),
          (vaTxs as any[]).map(vaTxToUnified),
          (onchain as any[]).map(onchainToUnified),
        )
        const found = all.find((t) => t.reference === decodedRef) || null
        if (found) setTx(found)
        else if (!initialTx) setTx(null)
      } catch {
        if (!initialTx) setTx(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [decodedRef, token, address, initialTx])

  const detailEntries = useMemo(() => {
    if (!tx?.details) return []
    const entries = Object.entries(tx.details)
      .filter(([, value]) => value !== null && value !== undefined && value !== '')
      .map(([key, value]) => ({ key, label: detailLabel(key), value: formatValue(value) }))
    const rank = (key: string) => {
      const i = DETAIL_ORDER.indexOf(key)
      return i === -1 ? DETAIL_ORDER.length : i
    }
    return entries.sort((a, b) => rank(a.key) - rank(b.key))
  }, [tx])

  const stablecoin = tx?.asset?.toUpperCase()
  const stablecoinSymbol = stablecoin === 'USDC' || stablecoin === 'USDT' ? stablecoin as Stablecoin : null
  const displayAmount = stablecoinSymbol
    ? tx!.amountText.replace(new RegExp(`\\s*${stablecoinSymbol}$`, 'i'), '')
    : tx?.amountText
  const displayLabel = stablecoinSymbol
    ? tx!.label.replace(new RegExp(`\\s+${stablecoinSymbol}$`, 'i'), '')
    : tx?.label

  const handleCopy = async () => {
    if (!tx) return
    try {
      await navigator.clipboard.writeText(tx.reference)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      /* clipboard unavailable */
    }
  }

  const handleBack = () => navigate(navState?.from || '/transactions')

  if (loading && !tx) {
    return (
      <main className="min-h-[70vh] flex items-center justify-center px-4 py-6">
        <SquareMorphLoader label="Loading transaction…" />
      </main>
    )
  }

  if (!tx) {
    return (
      <main className="w-full px-4 md:px-6 py-6">
        <div className="mx-auto max-w-xl rounded-2xl border border-gray-200 bg-white p-10 text-center">
          <p className="text-sm font-medium text-gray-900">Transaction not found</p>
          <p className="mt-1 text-xs text-gray-500">
            We couldn’t locate this transaction in your history.
          </p>
          <button
            onClick={handleBack}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-green-800 px-4 py-2 text-sm font-medium text-white hover:bg-green-900"
          >
            <ArrowLeft size={16} /> Back
          </button>
        </div>
      </main>
    )
  }

  const isIn = tx.direction === 'in'
  const DirectionIcon = isIn ? ArrowDownLeft : ArrowUpRight
  const source = sourceLabel(tx.source)

  const baseRows: Array<{ label: string; value: string }> = [
    { label: 'Transaction Type', value: tx.label },
    { label: 'Direction', value: isIn ? 'Incoming (Credit)' : 'Outgoing (Debit)' },
    { label: 'Status', value: statusLabel(tx.status) },
    { label: 'Date & Time', value: formatDateTime(tx.date) },
  ]
  if (source) baseRows.push({ label: 'Source', value: source })
  if (tx.asset) baseRows.push({ label: 'Asset', value: tx.asset })
  else if (tx.currency) baseRows.push({ label: 'Currency', value: tx.currency })

  return (
    <main className="w-full px-4 md:px-6 py-6 print:p-0">
      <div className="mx-auto max-w-3xl print:max-w-none">
        <div className="mb-5 flex items-center justify-between gap-3 print:hidden">
          <button
            onClick={handleBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 transition-colors hover:text-black"
          >
            <ArrowLeft size={16} /> Back to transactions
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-green-800 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-green-900 focus:outline-none focus:ring-2 focus:ring-green-700/30"
          >
            <Printer size={16} /> Print Receipt
          </button>
        </div>

        <section className="print-receipt overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className={`h-1.5 w-full ${isIn ? 'bg-green-700' : 'bg-gray-800'}`} />

          <div className="p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-6">
              <div className="flex items-center gap-3">
                <img src={zeroLogo} alt="Zero Wallet" className="h-10 w-10 rounded-xl object-cover" />
                <div>
                  <p className="text-base font-bold tracking-tight text-black">Zero Wallet</p>
                  <p className="text-xs text-gray-500">Transaction Receipt</p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${statusPillClass(tx.status)}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass(tx.status)}`} />
                {statusLabel(tx.status)}
              </span>
            </div>

            <div className="border-b border-gray-100 py-7">
              <div className="flex items-start gap-4">
                <span
                  className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                    isIn ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  <DirectionIcon size={20} />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    {isIn ? 'Amount Received' : 'Amount Sent'}
                  </p>
                  <p
                    className={`mt-1.5 text-3xl font-bold tabular-nums tracking-tight sm:text-4xl ${
                      isIn ? 'text-green-700' : 'text-gray-900'
                    }`}
                  >
                    {isIn ? '+' : '−'}
                    {displayAmount}{stablecoinSymbol && <StablecoinLogo symbol={stablecoinSymbol} size={22} className="ml-2 align-[-4px]" />}
                  </p>
                  {tx.fiatText && <p className="mt-1 text-sm text-gray-500">{tx.fiatText}</p>}
                  <p className="mt-2 flex items-center justify-center gap-1.5 text-sm font-medium text-gray-700">{displayLabel}{stablecoinSymbol && <StablecoinLogo symbol={stablecoinSymbol} size={16} />}</p>
                </div>
              </div>
            </div>

            <div className="border-b border-gray-100 py-6">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    Reference
                  </p>
                  <p className="mt-1 break-all font-mono text-xs font-medium text-gray-800 sm:text-sm">
                    {tx.reference}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label="Copy reference"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:border-green-200 hover:bg-green-50 hover:text-green-800 print:hidden"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <div className="pt-6">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                Transaction Details
              </h2>
              <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                {baseRows.map((row) => (
                  <div key={row.label} className="min-w-0">
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                      {row.label}
                    </dt>
                    <dd className="mt-1 break-words text-sm font-medium text-gray-800">
                      {row.value}
                    </dd>
                  </div>
                ))}
                {detailEntries.map((row) => (
                  <div key={row.key} className="min-w-0">
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                      {row.label}
                    </dt>
                    <dd className="mt-1 break-words text-sm font-medium text-gray-800">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {tx.signature && (
              <div className="mt-6 rounded-xl border border-gray-100 bg-gray-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  Solana Transaction Hash
                </p>
                <p className="mt-1.5 break-all font-mono text-xs text-gray-700">{tx.signature}</p>
                <a
                  href={`https://explorer.solana.com/tx/${tx.signature}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-green-700 hover:text-green-900 print:hidden"
                >
                  View on Solana Explorer <ExternalLink size={12} />
                </a>
              </div>
            )}

            <div className="mt-8 border-t border-dashed border-gray-200 pt-5">
              <p className="text-xs text-gray-500">
                This receipt is an official record of your transaction on Zero Wallet.
              </p>
              <p className="mt-1 text-[11px] text-gray-400">
                Keep this document for your records. For support, contact support@zeromobile.site.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}
