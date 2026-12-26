import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react'
import { Connection, PublicKey } from '@solana/web3.js'
import { usePrivy } from '@privy-io/react-auth'
import {
  Search,
  Store,
  MapPin,
  Star,
  ArrowUpRight,
  X,
  UtensilsCrossed,
  ShoppingBasket,
  Shirt,
  Scissors,
  Car,
  HeartPulse,
  Smartphone,
  Wrench,
  GraduationCap,
  LayoutGrid,
  BadgeCheck,
  Wallet,
  ScanLine,
} from 'lucide-react'
import { env } from '../lib/env'
import { mapPrivyUser, isSolanaAddress, usePrivyChains } from '../lib/privy.tsx'
import { paySolanaPay, parseSolanaPayUrl, type ParsedSolanaPay } from '../lib/solanaPay'
import QrScannerModal from '../components/QrScannerModal'

type Merchant = {
  userId: string
  name: string
  businessName: string
  category: string
  categoryOther: string
  logoUrl: string
  mapPin: { lat?: number; lng?: number; address?: string } | null
  createdAt: string | null
}

type CategoryMeta = {
  label: string
  Icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>
}

const CATEGORY_META: Record<string, CategoryMeta> = {
  food_drinks: { label: 'Food & drinks', Icon: UtensilsCrossed },
  groceries: { label: 'Groceries', Icon: ShoppingBasket },
  fashion: { label: 'Fashion', Icon: Shirt },
  beauty_salon: { label: 'Beauty & salon', Icon: Scissors },
  transport: { label: 'Transport', Icon: Car },
  health: { label: 'Health', Icon: HeartPulse },
  electronics: { label: 'Electronics', Icon: Smartphone },
  services_repairs: { label: 'Services & repairs', Icon: Wrench },
  education: { label: 'Education', Icon: GraduationCap },
  other: { label: 'Other', Icon: Store },
}

const CATEGORY_ORDER = Object.keys(CATEGORY_META)

function getCategoryMeta(slug: string): CategoryMeta {
  return CATEGORY_META[slug] || CATEGORY_META.other
}

function getCategoryLabel(m: Merchant): string {
  if (m.category === 'other' && m.categoryOther) return m.categoryOther
  return getCategoryMeta(m.category).label
}

function resolveLogoUrl(url?: string): string | null {
  const trimmed = (url || '').trim()
  if (!trimmed) return null
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (trimmed.startsWith('//')) return `https:${trimmed}`
  if (trimmed.startsWith('/')) return `${env.zerospendUrl.replace(/\/$/, '')}${trimmed}`
  return null
}

function MerchantLogo({
  merchant,
  size = 'md',
  shape = 'rounded',
}: {
  merchant: Merchant
  size?: 'sm' | 'md' | 'lg' | 'xl'
  shape?: 'rounded' | 'circle'
}) {
  const [failed, setFailed] = useState(false)
  const src = resolveLogoUrl(merchant.logoUrl)
  useEffect(() => { setFailed(false) }, [src])

  const dims =
    size === 'xl'
      ? 'h-14 w-14 sm:h-16 sm:w-16 text-lg'
      : size === 'lg'
        ? 'h-16 w-16 text-lg'
        : size === 'sm'
          ? 'h-10 w-10 text-sm'
          : 'h-12 w-12 text-base'
  const shapeClass = shape === 'circle' ? 'rounded-full' : 'rounded-xl'

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={`${merchant.businessName || merchant.name || 'Merchant'} logo`}
        onError={() => setFailed(true)}
        referrerPolicy="no-referrer"
        loading="lazy"
        className={`${dims} ${shapeClass} shrink-0 border border-gray-100 bg-white object-cover`}
      />
    )
  }

  const { Icon } = getCategoryMeta(merchant.category)
  return (
    <div
      className={`${dims} ${shapeClass} flex shrink-0 items-center justify-center border border-green-100 bg-green-50 text-green-800`}
      aria-hidden="true"
    >
      <Icon
        size={size === 'xl' ? 24 : size === 'lg' ? 26 : size === 'sm' ? 17 : 20}
        strokeWidth={2}
      />
    </div>
  )
}

export default function MerchantsPage() {
  const [merchants, setMerchants] = useState<Merchant[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [selected, setSelected] = useState<Merchant | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      try {
        const res = await fetch(`${env.zerospendUrl}/api/zerospend/merchant/directory`)
        const json = await res.json().catch(() => ({}))
        if (cancelled) return
        setMerchants(Array.isArray(json?.merchants) ? json.merchants : [])
      } catch {
        if (!cancelled) setMerchants([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const availableCategories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const m of merchants) {
      if (!m.category) continue
      counts.set(m.category, (counts.get(m.category) || 0) + 1)
    }
    return Array.from(counts.entries())
      .map(([slug, count]) => ({ slug, count }))
      .sort((a, b) => {
        const ai = CATEGORY_ORDER.indexOf(a.slug)
        const bi = CATEGORY_ORDER.indexOf(b.slug)
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
      })
  }, [merchants])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return merchants.filter((m) => {
      if (category !== 'all' && m.category !== category) return false
      if (!q) return true
      const haystack = [
        m.businessName,
        m.name,
        m.categoryOther,
        getCategoryLabel(m),
        m.mapPin?.address,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [merchants, query, category])

  const topChoices = useMemo(() => merchants.slice(0, 3), [merchants])
  const remaining = useMemo(() => merchants.slice(3), [merchants])
  const isBrowsing = !query.trim() && category === 'all'

  const clearFilters = () => {
    setQuery('')
    setCategory('all')
  }

  return (
    <main className="w-full px-4 md:px-6 py-6">
      <div className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-green-800">Directory</p>
        <h1 className="mt-1 text-2xl md:text-3xl font-semibold tracking-tight text-black">Explore merchants</h1>
        <p className="mt-1 text-sm text-gray-500">
          Discover businesses on Zero and pay them with USDC on Solana or bank transfer.
        </p>
      </div>

      {/* Search */}
      <div className="relative max-w-xl mb-5">
        <Search size={18} strokeWidth={2} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search businesses, categories, locations…"
          className="w-full pl-11 pr-10 py-3 rounded-xl border border-gray-200 bg-white text-sm focus:ring-2 focus:ring-green-600/20 focus:border-green-600 outline-none"
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          >
            <X size={15} strokeWidth={2} />
          </button>
        )}
      </div>

      {/* Category filter */}
      {availableCategories.length > 0 && (
        <div className="mb-7">
          <div className="mb-2.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            <LayoutGrid size={13} strokeWidth={2} /> Browse by category
          </div>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            <CategoryChip
              active={category === 'all'}
              onClick={() => setCategory('all')}
              Icon={LayoutGrid}
              label="All"
              count={merchants.length}
            />
            {availableCategories.map(({ slug, count }) => {
              const meta = getCategoryMeta(slug)
              return (
                <CategoryChip
                  key={slug}
                  active={category === slug}
                  onClick={() => setCategory(slug)}
                  Icon={meta.Icon}
                  label={meta.label}
                  count={count}
                />
              )
            })}
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white border border-gray-200 rounded-2xl p-5 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-xl bg-gray-100" />
                <div className="flex-1">
                  <div className="h-4 w-32 bg-gray-100 rounded mb-2" />
                  <div className="h-3 w-20 bg-gray-100 rounded" />
                </div>
              </div>
              <div className="mt-4 h-4 w-3/4 bg-gray-100 rounded" />
              <div className="mt-5 pt-4 border-t border-gray-100 flex justify-between">
                <div className="h-3 w-24 bg-gray-100 rounded" />
                <div className="h-3 w-12 bg-gray-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : merchants.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
          <Store size={36} strokeWidth={1.5} className="mx-auto text-gray-300 mb-3" />
          <h3 className="text-sm font-semibold text-gray-900 mb-1">No merchants yet</h3>
          <p className="text-xs text-gray-500">Businesses will appear here as they join Zero.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
          <Search size={34} strokeWidth={1.5} className="mx-auto text-gray-300 mb-3" />
          <h3 className="text-sm font-semibold text-gray-900 mb-1">No merchants found</h3>
          <p className="text-xs text-gray-500 mb-4">Try a different search or category.</p>
          <button
            onClick={clearFilters}
            className="inline-flex items-center gap-1.5 rounded-xl bg-green-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-green-900 transition-colors"
          >
            Clear filters
          </button>
        </div>
      ) : isBrowsing ? (
        <div className="space-y-9">
          {/* Top choices */}
          <section>
            <div className="mb-4">
              <div className="flex items-center gap-2">
                <Star size={16} strokeWidth={2} className="text-green-800" />
                <h2 className="text-base font-semibold text-gray-900">Top choices</h2>
              </div>
              <p className="mt-0.5 text-sm text-gray-500">Featured businesses to check out first</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {topChoices.map((m) => (
                <MerchantCard key={m.userId} merchant={m} onView={() => setSelected(m)} />
              ))}
            </div>
          </section>

          {remaining.length > 0 && (
            <section>
              <div className="mb-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-gray-900">All merchants</h2>
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-500 tabular-nums">
                    {remaining.length}
                  </span>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {remaining.map((m) => (
                  <MerchantCard key={m.userId} merchant={m} onView={() => setSelected(m)} />
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <section>
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-gray-900">
                {category === 'all' ? 'Results' : getCategoryMeta(category).label}
              </h2>
              <p className="mt-0.5 text-sm text-gray-500">
                {filtered.length} {filtered.length === 1 ? 'merchant' : 'merchants'} found
              </p>
            </div>
            <button
              onClick={clearFilters}
              className="text-sm font-medium text-green-800 hover:underline"
            >
              Clear filters
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((m) => (
              <MerchantCard key={m.userId} merchant={m} onView={() => setSelected(m)} />
            ))}
          </div>
        </section>
      )}

      {selected && <MerchantDetailsModal merchant={selected} onClose={() => setSelected(null)} />}
    </main>
  )
}

function CategoryChip({
  active,
  onClick,
  Icon,
  label,
  count,
}: {
  active: boolean
  onClick: () => void
  Icon: CategoryMeta['Icon']
  label: string
  count?: number
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
        active
          ? 'border-green-800 bg-green-800 text-white'
          : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900'
      }`}
    >
      <Icon size={16} strokeWidth={2} className={active ? 'text-white' : 'text-gray-400'} />
      <span>{label}</span>
      {count !== undefined && (
        <span className={`text-[11px] tabular-nums ${active ? 'text-green-100' : 'text-gray-400'}`}>{count}</span>
      )}
    </button>
  )
}

function MerchantCard({ merchant, onView }: { merchant: Merchant; onView: () => void }) {
  const meta = getCategoryMeta(merchant.category)
  const Icon = meta.Icon
  const categoryLabel = getCategoryLabel(merchant)
  const since = merchant.createdAt ? new Date(merchant.createdAt).getFullYear() : null
  const name = merchant.businessName || merchant.name || 'Merchant'

  return (
    <article className="flex flex-col rounded-2xl border border-gray-200 bg-white p-5 transition-colors hover:border-gray-300">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <MerchantLogo merchant={merchant} />
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-semibold text-gray-900">{name}</h3>
            <p className="mt-0.5 inline-flex max-w-full items-center gap-1 text-xs text-gray-500">
              <Icon size={12} strokeWidth={2} className="shrink-0 text-green-700" />
              <span className="truncate">{categoryLabel}</span>
            </p>
          </div>
        </div>
        <button
          onClick={onView}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-green-800 hover:bg-green-50"
        >
          View <ArrowUpRight size={13} strokeWidth={2} />
        </button>
      </div>

      {merchant.mapPin?.address && (
        <p className="mt-4 flex items-start gap-1.5 text-sm text-gray-500">
          <MapPin size={15} strokeWidth={2} className="mt-0.5 shrink-0 text-gray-400" />
          <span className="line-clamp-2">{merchant.mapPin.address}</span>
        </p>
      )}

      <div className="mt-auto pt-4">
        <div className="flex items-center justify-between border-t border-gray-100 pt-4">
          <span className="text-xs text-gray-400">{since ? `On Zero since ${since}` : 'Zero merchant'}</span>
          <button
            onClick={onView}
            className="inline-flex items-center gap-1 text-sm font-medium text-green-800 hover:text-green-900"
          >
            View details <ArrowUpRight size={14} strokeWidth={2} />
          </button>
        </div>
      </div>
    </article>
  )
}

function MerchantDetailsModal({ merchant, onClose }: { merchant: Merchant; onClose: () => void }) {
  const meta = getCategoryMeta(merchant.category)
  const Icon = meta.Icon
  const name = merchant.businessName || merchant.name || 'Merchant'
  const categoryLabel = getCategoryLabel(merchant)
  const since = merchant.createdAt
    ? new Date(merchant.createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    : null

  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const walletAddress = isSolanaAddress(privyUser?.walletAddress) ? privyUser!.walletAddress! : ''
  const { signSolanaTransaction } = usePrivyChains()
  const [scannerOpen, setScannerOpen] = useState(false)
  const [scanned, setScanned] = useState<ParsedSolanaPay | null>(null)
  const [paying, setPaying] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)
  const [paySig, setPaySig] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const handleScan = useCallback((text: string) => {
    setScannerOpen(false)
    setPayError(null)
    setPaySig(null)
    setNotice(null)
    const trimmed = text.trim()
    if (!trimmed) return
    // Invoice/checkout link → open the payment page.
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const url = new URL(trimmed)
        if (/\/(invoice|checkout)\/[^/]+$/.test(url.pathname)) {
          window.location.assign(url.pathname + url.search)
          return
        }
      } catch { /* fall through */ }
    }
    const parsed = parseSolanaPayUrl(trimmed)
    if (!parsed) {
      setScanned(null)
      setNotice('That QR code is not a Solana Pay payment request.')
      return
    }
    setScanned(parsed)
  }, [])

  const payScanned = async () => {
    if (!scanned) return
    if (!walletAddress) {
      setPayError('No Solana wallet connected.')
      return
    }
    setPaying(true)
    setPayError(null)
    try {
      const connection = new Connection(env.rpcFastUrl, 'confirmed')
      const owner = new PublicKey(walletAddress)
      const { signature } = await paySolanaPay({
        connection,
        owner,
        recipient: scanned.recipient,
        amountUsdc: scanned.amountUsdc,
        reference: scanned.reference,
        signTransaction: signSolanaTransaction,
      })
      setPaySig(signature)
      setScanned(null)
    } catch (e: any) {
      setPayError(e?.message || 'Payment failed. Please try again.')
    } finally {
      setPaying(false)
    }
  }

  return (
    <>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-0 sm:p-2"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-4xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[94vh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Social-profile style header */}
        <div className="relative shrink-0">
          <div className="relative h-20 overflow-hidden bg-gradient-to-r from-[#0f3d28] via-[#166534] to-[#1f7a4d]">
            <div className="absolute -right-12 -top-20 h-52 w-52 rounded-full bg-white/5" />
            <div className="absolute right-28 -bottom-24 h-48 w-48 rounded-full bg-white/5" />
            <button
              onClick={onClose}
              aria-label="Close merchant details"
              className="absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/20 text-white backdrop-blur-sm transition-colors hover:bg-black/35"
            >
              <X size={17} strokeWidth={2} />
            </button>
          </div>

          <div className="relative z-10 px-5 pb-4 sm:px-6">
            <div className="-mt-8 flex items-end justify-between gap-3 sm:-mt-9">
              <div className="relative z-20 rounded-full bg-white p-1 ring-4 ring-white">
                <MerchantLogo merchant={merchant} size="xl" shape="circle" />
              </div>
              <span className="mb-1 inline-flex shrink-0 items-center gap-1 rounded-full border border-green-100 bg-green-50 px-2.5 py-1 text-[11px] font-medium text-green-800">
                <BadgeCheck size={13} strokeWidth={2} /> Zero merchant
              </span>
            </div>

            <div className="mt-2.5">
              <h2 className="truncate text-lg font-semibold tracking-tight text-gray-900 sm:text-xl">{name}</h2>
              <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-gray-500 sm:text-sm">
                <Icon size={14} strokeWidth={2} className="text-green-700" />
                <span>{categoryLabel}</span>
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 sm:text-sm">
                {merchant.mapPin?.address && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin size={13} strokeWidth={2} className="text-gray-400" />
                    {merchant.mapPin.address}
                  </span>
                )}
                {since && <span>On Zero since {since}</span>}
              </div>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain border-t border-gray-100 p-4 sm:p-6">
          <div className="grid gap-5 md:grid-cols-[1fr_290px]">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400">Merchant details</h3>
              <dl className="mt-3 space-y-2.5 text-sm">
                <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-2.5">
                  <dt className="text-gray-400">Business</dt>
                  <dd className="text-right font-medium text-gray-900">{name}</dd>
                </div>
                <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-2.5">
                  <dt className="text-gray-400">Category</dt>
                  <dd className="text-right text-gray-900">
                    {meta.label}
                    {merchant.category === 'other' && merchant.categoryOther ? ` · ${merchant.categoryOther}` : ''}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-2.5">
                  <dt className="text-gray-400">Location</dt>
                  <dd className="text-right text-gray-900">{merchant.mapPin?.address || 'Not provided'}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-gray-400">Merchant ID</dt>
                  <dd className="break-all text-right font-mono text-xs text-gray-600">{merchant.userId}</dd>
                </div>
              </dl>

              <div className="mt-4 rounded-xl border border-gray-100 bg-gray-50 p-3 text-xs leading-relaxed text-gray-500">
                Ask {name} for a Zero invoice or checkout link and pay with USDC on Solana — or scan their Solana Pay QR code above.
              </div>
            </div>

            {/* Scan QR to pay */}
            <div className="rounded-2xl border border-gray-200 bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-gray-900">Pay with USDC</p>
                  <p className="mt-0.5 text-[11px] text-gray-500">Scan a Solana Pay QR code or invoice link</p>
                </div>
                <span className="rounded-full border border-green-100 bg-green-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-green-700">
                  Solana Pay
                </span>
              </div>

              {!scanned ? (
                <>
                  <button
                    type="button"
                    onClick={() => { setNotice(null); setPayError(null); setScannerOpen(true) }}
                    className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-green-800 text-sm font-medium text-white transition-colors hover:bg-green-900"
                  >
                    <ScanLine size={17} strokeWidth={2} /> Scan QR code to pay
                  </button>
                  {notice && <p className="mt-2 text-center text-[11px] leading-relaxed text-amber-700">{notice}</p>}
                  <p className="mt-2 text-center text-[11px] leading-relaxed text-gray-400">
                    Point your camera at the merchant’s Solana Pay QR code to pay with your wallet.
                  </p>
                </>
              ) : (
                <div className="mt-3 space-y-2.5">
                  <div className="rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3 text-right">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-gray-400">Amount</p>
                    <p className="text-2xl font-semibold tracking-tight text-gray-900 tabular-nums">
                      ${scanned.amountUsdc.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 })}
                    </p>
                    <p className="text-[11px] text-gray-400">USDC · Solana</p>
                  </div>
                  {scanned.label && (
                    <p className="truncate text-xs text-gray-600">
                      To: <span className="font-medium text-black">{scanned.label}</span>
                    </p>
                  )}
                  <p className="break-all font-mono text-[11px] text-gray-400">{scanned.recipient}</p>
                  <button
                    type="button"
                    onClick={payScanned}
                    disabled={paying || !walletAddress}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-green-800 text-sm font-medium text-white transition-colors hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Wallet size={16} strokeWidth={2} />
                    {paying ? 'Confirm in your wallet…' : `Pay $${scanned.amountUsdc.toFixed(2)} USDC`}
                  </button>
                  {payError && <p className="text-center text-[11px] text-red-500">{payError}</p>}
                  <button
                    type="button"
                    onClick={() => { setScanned(null); setPayError(null) }}
                    disabled={paying}
                    className="h-9 w-full rounded-lg border border-gray-200 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50"
                  >
                    Scan another
                  </button>
                </div>
              )}

              {paySig && (
                <div className="mt-3 rounded-xl border border-green-100 bg-green-50 p-3 text-center text-xs text-green-800">
                  Payment sent! <span className="break-all font-mono">{paySig.slice(0, 16)}…</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
    <QrScannerModal
      open={scannerOpen}
      onClose={() => setScannerOpen(false)}
      onScan={handleScan}
      title="Scan Solana Pay QR"
    />
    </>
  )
}
