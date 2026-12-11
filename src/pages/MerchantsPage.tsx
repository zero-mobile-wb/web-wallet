import { useEffect, useState } from 'react'
import { Search, Store, MapPin } from 'lucide-react'
import { env } from '../lib/env'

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

export default function MerchantsPage() {
  const [merchants, setMerchants] = useState<Merchant[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [categories, setCategories] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setLoading(true)
      try {
        const params = new URLSearchParams()
        if (query.trim()) params.set('query', query.trim())
        if (category !== 'all') params.set('category', category)
        const qs = params.toString()
        const res = await fetch(`${env.zerospendUrl}/api/zerospend/merchant/directory${qs ? `?${qs}` : ''}`)
        const json = await res.json().catch(() => ({}))
        if (cancelled) return
        const list: Merchant[] = Array.isArray(json?.merchants) ? json.merchants : []
        setMerchants(list)
        if (category === 'all' && !query.trim()) {
          setCategories(Array.from(new Set(list.map((m) => m.category).filter(Boolean))).sort())
        }
      } catch {
        if (!cancelled) setMerchants([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 350)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, category])

  return (
    <main className="w-full px-4 md:px-6 py-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-black mb-1">Merchants</h1>
        <p className="text-sm text-gray-500">Businesses on Zero you can pay with an invoice or checkout</p>
      </div>

      {/* Search + categories */}
      <div className="relative mb-4 max-w-md">
        <Search size={18} strokeWidth={2} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search businesses…"
          className="w-full pl-10 pr-4 py-3 rounded-lg border border-gray-200 bg-white focus:ring-2 focus:ring-green-600/20 focus:border-green-600 outline-none"
        />
      </div>
      {categories.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-6">
          {['all', ...categories].map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                category === c
                  ? 'bg-green-800 text-white'
                  : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-black'
              }`}
            >
              {c === 'all' ? 'All' : c}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white border border-gray-200 rounded-2xl p-5 animate-pulse">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-xl bg-gray-100" />
                <div className="flex-1">
                  <div className="h-4 w-32 bg-gray-100 rounded mb-2" />
                  <div className="h-3 w-20 bg-gray-100 rounded" />
                </div>
              </div>
              <div className="h-4 w-3/4 bg-gray-100 rounded mb-2" />
              <div className="h-4 w-1/2 bg-gray-100 rounded" />
            </div>
          ))}
        </div>
      ) : merchants.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
          <Store size={40} strokeWidth={1.5} className="mx-auto text-gray-300 mb-3" />
          <h3 className="text-sm font-medium text-gray-900 mb-1">No merchants found</h3>
          <p className="text-xs text-gray-500">Try a different search or category.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {merchants.map((m) => (
            <div key={m.userId} className="bg-white border border-gray-200 rounded-2xl p-5 hover:border-gray-300 transition-colors">
              <div className="flex items-center gap-3 mb-3">
                {m.logoUrl ? (
                  <img src={m.logoUrl} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-green-600 text-white flex items-center justify-center shrink-0 text-lg font-bold">
                    {(m.businessName || '?').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-black truncate">{m.businessName}</p>
                  <p className="text-xs text-gray-400 truncate">
                    {[m.category, m.categoryOther].filter(Boolean).join(' · ') || 'Merchant'}
                  </p>
                </div>
              </div>
              {m.mapPin?.address && (
                <p className="flex items-start gap-1.5 text-sm text-gray-500">
                  <MapPin size={15} strokeWidth={2} className="shrink-0 mt-0.5 text-gray-400" />
                  <span className="truncate">{m.mapPin.address}</span>
                </p>
              )}
              {m.createdAt && (
                <p className="text-xs text-gray-400 mt-2">
                  On Zero since {new Date(m.createdAt).getFullYear()}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  )
}
