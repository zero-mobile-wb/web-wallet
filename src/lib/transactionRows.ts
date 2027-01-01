// Shared transaction row normalization for the Dashboard recent-transactions
// table and the /transactions page, so both render identically: same labels,
// same amount formatting, same status pills (pending/completed/etc.).

export interface UnifiedTx {
  reference: string
  kind: string // onramp | offramp | send | card | va | onchain
  label: string
  direction: 'in' | 'out'
  amountText: string // unsigned display amount, e.g. "₦500.00" or "1 USDC"
  fiatText?: string // secondary line, e.g. "→ ₦1,486.98"
  status: string // effective status key (successful, completed, pending, awaiting_deposit, ...)
  date: string
  source?: 'server' | 'va' | 'onchain'
  asset?: string | null
  currency?: string | null
  amountValue?: number | null
  details?: Record<string, any>
  signature?: string
  raw?: any
}

const CRYPTO_ASSETS = ['USDC', 'USDT', 'SOL']

const fmtNgn = (n: any) =>
  `₦${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`

const fmtCrypto = (n: any) =>
  Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 6 })

const assetUpper = (t: any) => String(t?.asset || '').toUpperCase()

export function isCryptoAsset(t: any) {
  return CRYPTO_ASSETS.includes(assetUpper(t))
}

export function statusLabel(s?: string) {
  if (!s) return 'Pending'
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function statusPillClass(status?: string) {
  const s = String(status || '').toLowerCase()
  if (['successful', 'completed', 'sent', 'success', 'settled'].includes(s)) {
    return 'bg-green-50 text-green-700 border-green-100'
  }
  if (['failed', 'error', 'expired'].includes(s)) {
    return 'bg-red-50 text-red-700 border-red-100'
  }
  return 'bg-gray-50 text-gray-700 border-gray-100'
}

export function statusDotClass(status?: string) {
  const s = String(status || '').toLowerCase()
  if (['successful', 'completed', 'sent', 'success', 'settled'].includes(s)) return 'bg-green-500'
  if (['failed', 'error', 'expired'].includes(s)) return 'bg-red-500'
  return 'bg-amber-400'
}

export function kindPillClass(kind: string) {
  switch (kind) {
    case 'onramp':
    case 'va':
      return 'bg-green-50 text-green-700 border-green-100'
    case 'offramp':
      return 'bg-red-50 text-red-700 border-red-100'
    case 'send':
      return 'bg-amber-50 text-amber-700 border-amber-100'
    case 'card':
      return 'bg-purple-50 text-purple-700 border-purple-100'
    case 'onchain':
      return 'bg-sky-50 text-sky-700 border-sky-100'
    default:
      return 'bg-gray-50 text-gray-700 border-gray-100'
  }
}

function labelFor(t: any): string {
  const direction = t.direction === 'in' ? 'in' : 'out'
  switch (t.kind) {
    case 'onramp':
      return assetUpper(t) && assetUpper(t) !== 'NGN' ? `Deposit ${assetUpper(t)}` : 'NGN Deposit'
    case 'offramp':
      return t.asset === 'NGN' ? 'Withdrawn from Virtual Account' : `Offramp ${assetUpper(t) || 'USDC'}`
    case 'send':
      return t.details?.bankName ? `To ${t.details.bankName}` : 'NGN Sent'
    case 'card':
      return direction === 'in' ? 'Card Top-up' : 'Card Spend'
    case 'va':
      return direction === 'in' ? 'NGN Received (Bitnob VA)' : 'Withdrawn from Virtual Account'
    case 'onchain':
      return t.label || 'On-chain'
    case 'airtime':
      return 'Airtime'
    case 'data':
      return 'Data'
    case 'giftcard':
      return t.details?.productName ? `Gift Card · ${t.details.productName}` : 'Gift Card'
    case 'electricity':
      return t.details?.productName || 'Electricity'
    default:
      return String(t.kind || 'Transaction')
  }
}

/** Map a server transaction (GET /api/zerospend/transactions) to a unified row. */
export function serverTxToUnified(t: any): UnifiedTx {
  const direction: 'in' | 'out' = t.direction === 'in' ? 'in' : 'out'
  let amountText: string
  let fiatText: string | undefined

  if (t.kind === 'offramp' && isCryptoAsset(t)) {
    // Offramp amount is the crypto sent; NGN payout is details.fiatAmount.
    amountText = `${fmtCrypto(t.amount)} ${assetUpper(t)}`
    if (t.details?.fiatAmount != null) fiatText = `→ ${fmtNgn(t.details.fiatAmount)}`
  } else if (t.kind === 'onramp' && isCryptoAsset(t)) {
    // Lead with the stablecoin delivered; keep the Naira payment as context.
    const assetAmount = Number(t.details?.assetAmount ?? t.details?.usdcAmount)
    const assetSymbol = String(t.details?.assetCurrency || t.asset || 'USDC').toUpperCase()
    if (assetAmount > 0 && CRYPTO_ASSETS.includes(assetSymbol)) {
      amountText = `${fmtCrypto(assetAmount)} ${assetSymbol}`
      fiatText = `Paid ${fmtNgn(t.amount)}`
    } else {
      amountText = fmtNgn(t.amount)
    }
  } else if (['airtime', 'data', 'giftcard', 'electricity'].includes(t.kind)) {
    amountText = `${fmtCrypto(t.amount)} ${assetUpper(t) || 'USDC'}`
    if (t.details?.ngnAmount != null && Number(t.details.ngnAmount) > 0) {
      fiatText = `→ ${fmtNgn(t.details.ngnAmount)}`
    } else if (t.details?.packageLabel || t.details?.bundle) {
      fiatText = String(t.details.packageLabel || t.details.bundle)
    }
  } else {
    amountText = fmtNgn(t.amount)
  }

  return {
    reference: t.reference,
    kind: t.kind,
    label: labelFor(t),
    direction,
    amountText,
    fiatText,
    status: t.effectiveStatus || t.status || 'pending',
    date: t.createdAt || '',
    source: 'server',
    asset: t.kind === 'onramp' && t.details?.assetCurrency ? String(t.details.assetCurrency).toUpperCase() : t.asset ?? null,
    currency: t.currency ?? null,
    amountValue: t.amount ?? null,
    details: t.details || {},
    raw: t,
  }
}

/** Map a Bitnob VA transaction (GET /va-transactions) to a unified row. */
export function vaTxToUnified(t: any): UnifiedTx {
  const type = String(t.type || '').toLowerCase()
  const direction: 'in' | 'out' =
    type === 'debit' || type === 'withdrawal' ? 'out' : 'in'
  return {
    reference: t.reference || t.id || t.providerTransactionId || 'va',
    kind: 'va',
    label: labelFor({ kind: 'va', direction }),
    direction,
    amountText: fmtNgn(t.amount),
    status: String(t.status || 'successful').toLowerCase(),
    date: t.createdAt || '',
    source: 'va',
    currency: t.currency || 'NGN',
    amountValue: t.amount ?? null,
    details: {
      providerTransactionId: t.providerTransactionId || null,
      ledgerTransactionId: t.ledgerTransactionId || null,
      type: t.type || null,
    },
    raw: t,
  }
}

/** Map an on-chain activity item (Solana) to a unified row. */
export function onchainToUnified(a: any): UnifiedTx {
  return {
    reference: a.signature ? `${a.signature.slice(0, 8)}…${a.signature.slice(-8)}` : 'onchain',
    kind: 'onchain',
    label: a.label || 'On-chain',
    direction: a.type === 'in' ? 'in' : 'out',
    amountText: String(a.amount ?? ''),
    status: 'completed',
    date: a.date || '',
    source: 'onchain',
    signature: a.signature,
    raw: a,
  }
}

/**
 * Merge unified rows, deduping by reference (first occurrence wins — pass
 * server records before VA API rows so the richer DB record is kept) and
 * sorting newest first.
 */
export function mergeUnified(...lists: UnifiedTx[][]): UnifiedTx[] {
  const seen = new Set<string>()
  const out: UnifiedTx[] = []
  for (const list of lists) {
    for (const tx of list) {
      if (!tx.reference || seen.has(tx.reference)) continue
      seen.add(tx.reference)
      out.push(tx)
    }
  }
  out.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
  return out
}
