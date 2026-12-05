import { useState, useEffect } from 'react'
import { ArrowUp, ArrowDown, Activity } from 'lucide-react'
import { getTokenChart, getTokenInfo, mapMintToCoinGeckoId, getJupiterPriceByMint } from '../services'
import type { SPLToken } from '../types'

interface TokenAnalyticsCardProps {
  token: SPLToken
}

interface PricePoint { time: number; price: number }

interface PriceData {
  usd: number
  change24h: number | null
  source: 'coingecko' | 'jupiter'
  marketCap?: number | null
  volume24h?: number | null
  marketCapRank?: number | null
  fullyDilutedValuation?: number | null
  circulatingSupply?: number | null
  totalSupply?: number | null
  maxSupply?: number | null
  ath?: number | null
  atl?: number | null
  isVerified?: boolean | null
}

export default function TokenAnalyticsCard({ token }: TokenAnalyticsCardProps) {
  const [priceData, setPriceData] = useState<PriceData | null>(null)
  const [chartData, setChartData] = useState<PricePoint[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const coinId = mapMintToCoinGeckoId(token.mint)

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true)
        setError(null)

        if (coinId) {
          const [infoRes, chartRes] = await Promise.all([
            getTokenInfo(coinId),
            getTokenChart(coinId, 7),
          ])
          const md = infoRes?.market_data || {}
          const data: PriceData = {
            usd: md.current_price?.usd || 0,
            change24h: md.price_change_percentage_24h ?? null,
            source: 'coingecko',
            marketCap: md.market_cap?.usd ?? null,
            volume24h: md.total_volume?.usd ?? null,
            marketCapRank: md.market_cap_rank ?? null,
            fullyDilutedValuation: md.fully_diluted_valuation?.usd ?? null,
            circulatingSupply: md.circulating_supply ?? null,
            totalSupply: md.total_supply ?? null,
            maxSupply: md.max_supply ?? null,
            ath: md.ath?.usd ?? null,
            atl: md.atl?.usd ?? null,
          }
          setPriceData(data)
          const points = (chartRes?.prices || []).map((p: any) => ({ time: p[0], price: p[1] }))
          setChartData(points)
        } else {
          const usdPrice = await getJupiterPriceByMint(token.mint)
          if (usdPrice != null) {
            setPriceData({
              usd: usdPrice,
              change24h: null,
              source: 'jupiter',
              isVerified: null,
            })
          } else {
            setError('Price data not available for this token')
          }
        }
      } catch (e: any) {
        setError(e?.message?.includes('fetch') ? 'Failed to load price data — check your connection' : e?.message || 'Failed to load analytics')
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [coinId, token.mint])

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 p-6">
        <div className="h-4 bg-gray-100 rounded w-full mb-2"></div>
        <div className="h-4 bg-gray-100 rounded w-3/4 mb-2"></div>
        <div className="h-4 bg-gray-100 rounded w-1/2"></div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-white rounded-2xl border border-red-100 p-6 text-center">
        <Activity size={32} strokeWidth={2} className="mx-auto text-red-400 mb-3" />
        <h3 className="font-bold text-gray-900">{token.symbol}</h3>
        <p className="text-sm text-red-600">{error}</p>
      </div>
    )
  }

  const pd = priceData!
  const hasChange = pd.change24h != null
  const isPositive = hasChange && (pd.change24h ?? 0) >= 0
  const changeColor = isPositive ? 'text-green-600' : 'text-red-600'

  const width = 200, height = 60
  const prices = chartData.map(p => p.price)
  const minPrice = prices.length > 0 ? Math.min(...prices) : 0
  const maxPrice = prices.length > 0 ? Math.max(...prices) : 0
  const range = maxPrice - minPrice || 1
  const points = chartData.map((p, i) => {
    const x = (i / (chartData.length - 1 || 1)) * width
    const y = height - ((p.price - minPrice) / range) * height
    return `${x},${y}`
  }).join(' ')

  const sourceLabel = pd.source === 'coingecko' ? 'CoinGecko' : 'Jupiter'

  const formatNumber = (n: number | null | undefined) => {
    if (n == null) return '—'
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 })
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-6 space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        {token.logoURI && (
          <img src={token.logoURI} alt={token.symbol} className="w-10 h-10 rounded-lg object-contain bg-gray-50" />
        )}
        <div className="flex-1 min-w-0">
          <h3 className="font-bold text-gray-900">{token.symbol}</h3>
          <p className="text-xs text-gray-500">{token.name}</p>
        </div>
        <div className="ml-auto text-right">
          <p className="font-bold text-gray-900">${formatNumber(pd.usd)}</p>
          {hasChange ? (
            <div className="flex items-center gap-1 text-xs font-medium">
              {isPositive ? <ArrowUp size={12} strokeWidth={2} /> : <ArrowDown size={12} strokeWidth={2} />}
              <span className={changeColor}>{isPositive ? '+' : ''}{(pd.change24h ?? 0).toFixed(2)}%</span>
            </div>
          ) : (
            <span className="text-xs text-gray-400">No 24h data</span>
          )}
        </div>
      </div>

      {/* Chart */}
      <div className="w-full h-24 bg-gray-50 rounded-xl border border-gray-100 relative overflow-hidden">
        {chartData.length > 0 && (
          <>
            <svg width={width} height={height} className="absolute top-3 left-3">
              <polyline points={points} fill="none" stroke="#0d5c54" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {chartData.map((p, i) => {
              const y = height - ((p.price - minPrice) / range) * height
              return (
                <div key={i} className={`absolute bottom-2 w-[1px] ${isPositive ? 'bg-green-400' : 'bg-red-400'}`} style={{ height: `${Math.max(2, y)}px`, left: `${(i / (chartData.length - 1 || 1)) * 100}%` }} />
              )
            })}
          </>
        )}
        {chartData.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="text-xs text-gray-400">No chart data available</p>
          </div>
        )}
      </div>

      {/* Metrics grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {pd.source === 'coingecko' && (
          <>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">Market Cap</p>
              <p className="text-sm font-semibold text-gray-900">{formatNumber(pd.marketCap)}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">24h Volume</p>
              <p className="text-sm font-semibold text-gray-900">{formatNumber(pd.volume24h)}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">Rank</p>
              <p className="text-sm font-semibold text-gray-900">#{pd.marketCapRank || '—'}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">Fully Diluted</p>
              <p className="text-sm font-semibold text-gray-900">{formatNumber(pd.fullyDilutedValuation)}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">Circulating Supply</p>
              <p className="text-sm font-semibold text-gray-900">{formatNumber(pd.circulatingSupply)}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">Total Supply</p>
              <p className="text-sm font-semibold text-gray-900">{formatNumber(pd.totalSupply)}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">Max Supply</p>
              <p className="text-sm font-semibold text-gray-900">{pd.maxSupply != null ? formatNumber(pd.maxSupply) : '—'}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">All-Time High</p>
              <p className="text-sm font-semibold text-gray-900">${formatNumber(pd.ath)}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">All-Time Low</p>
              <p className="text-sm font-semibold text-gray-900">${formatNumber(pd.atl)}</p>
            </div>
          </>
        )}
        {pd.source === 'jupiter' && (
          <>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">Source</p>
              <p className="text-sm font-semibold text-gray-900">Jupiter</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">Verified</p>
              <p className="text-sm font-semibold text-gray-900">{pd.isVerified ? 'Yes' : 'No'}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">24h Change</p>
              <p className="text-sm font-semibold text-gray-900">—</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-500 uppercase font-semibold">Chart</p>
              <p className="text-sm font-semibold text-gray-900">—</p>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-gray-400 pt-2 border-t border-gray-100">
        <span>{sourceLabel} data</span>
        <span>Mint: {token.mint.slice(0, 8)}…{token.mint.slice(-4)}</span>
      </div>
    </div>
  )
}
