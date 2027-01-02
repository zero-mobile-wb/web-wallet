import { useEffect, useState } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowDownToLine, ArrowLeftRight, CreditCard, FileText, Send, Wallet } from 'lucide-react'
import { mapPrivyUser, isSolanaAddress } from '../lib/privy.tsx'
import { useLayout } from '../lib/layout'
import { useAuth } from '../contexts/AuthContext'
import { zerospendApi } from '../services/zerospend'
import { solanaApi, coingeckoApi, type ActivityItem } from '../services/solana'
import WalletBalanceCard from '../components/dashboard/WalletBalanceCard'
import NairaBalanceCard from '../components/dashboard/NairaBalanceCard'
import TransactionTable from '../components/dashboard/TransactionTable'
import {
  type UnifiedTx,
  serverTxToUnified,
  vaTxToUnified,
  onchainToUnified,
  mergeUnified,
} from '../lib/transactionRows'
import safeImg from '../assets/safe.png'
import ActivityChart from '../components/dashboard/ActivityChart'
import SquareMorphLoader from '../components/SquareMorphLoader'

type TokenBalance = {
  symbol: string
  name: string
  logoURI: string
  amount: number
}

export type TxRow = UnifiedTx

const COINGECKO_LOGOS = {
  USDC: 'https://assets.coingecko.com/coins/images/6319/large/USD_Coin_icon.png',
  USDT: 'https://assets.coingecko.com/coins/images/325/large/Tether.png',
}

export default function Dashboard() {
  const { onOpenZerospendSetup } = useLayout()
  const navigate = useNavigate()
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const { account, token, isAuthenticated, fetchProfile, logout } = useAuth()
  const [ngnBalance, setNgnBalance] = useState<number>(0)
  const [vaAccountNumber, setVaAccountNumber] = useState<string | null>(null)
  const [tokenBalances, setTokenBalances] = useState<TokenBalance[]>([])
  const [web3Txs, setWeb3Txs] = useState<TxRow[]>([])
  const [virtualTxs, setVirtualTxs] = useState<TxRow[]>([])
  const [prices, setPrices] = useState({ usdc: 1, usdt: 1, sol: 0 })
  const [ngnRate, setNgnRate] = useState<number>(1500)
  const [showNgn, setShowNgn] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    let refreshInProgress = false
    const load = async (showPageLoader = false) => {
      if (!showPageLoader && refreshInProgress) return
      let skeletonTimeout: number | undefined
      if (!showPageLoader) {
        refreshInProgress = true
        setRefreshing(true)
        // Keep the dashboard responsive if any one provider/RPC is slow.
        // The request continues and applies its fresh values when it finishes.
        skeletonTimeout = window.setTimeout(() => {
          if (mounted) setRefreshing(false)
        }, 1500)
      }
      try {
        if (showPageLoader) {
          setLoading(true)
          setRefreshing(true)
          setError(null)
        }
        const hasSession = Boolean(token && isAuthenticated)

        // Only query Solana RPC with a real Solana address — a stale EVM
        // address saved earlier would silently return zero everything.
        const walletAddress = isSolanaAddress(privyUser?.walletAddress)
          ? privyUser!.walletAddress
          : isSolanaAddress(account?.walletAddress)
            ? account!.walletAddress
            : undefined

        // Everything below is independent, so kick it all off at once:
        // profile → VA balance/txs (chained), Solana balances/activity,
        // server ledger transactions, and CoinGecko prices.
        const accountPromise = (async () => {
          if (!hasSession) return { profile: null as any, vaBalance: null as { available?: number } | null, vaTxs: null as any[] | null }
          let profile: any = null
          try {
            profile = await fetchProfile(token!)
          } catch { /* profile fetch failed */ }
          if (!profile) return { profile: null, vaBalance: null, vaTxs: null }
          const hasVA = Boolean(profile?.bitnobVirtualAccount?.account_number)
          const [vaBalance, vaTxs] = await Promise.all([
            hasVA ? zerospendApi.vaBalance(token!).catch(() => null) : Promise.resolve(null),
            hasVA ? zerospendApi.vaTransactions(token!, 100).catch(() => null as any[] | null) : Promise.resolve([] as any[]),
          ])
          return { profile, vaBalance, vaTxs }
        })()

        // Balances and activity in parallel — a slow token-account call
        // must not block the activity list (and vice versa).
        const solanaPromise = hasSession && walletAddress
          ? Promise.all([
              solanaApi.getTokenBalances(walletAddress).catch(() => null),
              solanaApi.getRecentActivity(walletAddress, 50).catch(() => null as ActivityItem[] | null),
            ])
          : Promise.resolve(null)

        // Virtual Account tab: server ledger (onramp/offramp/send/va/card)
        // merged with live Bitnob VA transactions, deduped by reference —
        // rendered with the same table + statuses as /transactions.
        const serverTxsPromise = hasSession
          ? zerospendApi.transactions(token!, 200).catch(() => null as any[] | null)
          : Promise.resolve([] as any[])

        // Live NGN per USD rate for the FX toggle (falls back to 1500).
        const ngnRatePromise = zerospendApi.offrampRate({ asset: 'usdc', network: 'solana', currency: 'NGN', country: 'NG' })
          .then((r: any) => Number(r?.data?.data?.rate ?? r?.data?.rate ?? r?.rate) || 1500)
          .catch(() => 1500)

        const [accountData, solanaData, serverTxs, p, rate] = await Promise.all([
          accountPromise,
          solanaPromise,
          serverTxsPromise,
          coingeckoApi.getPrices().catch(() => null),
          ngnRatePromise,
        ])

        if (!mounted) return

        const { profile, vaBalance, vaTxs } = accountData
        if (profile) {
          // Prefer this VA's balance (sum of its completed transactions) when
          // a Bitnob VA exists. Bitnob has no per-VA balance, so the server
          // derives it; fall back to the user's credited balanceNGN.
          if (profile.bitnobVirtualAccount?.account_number) {
            setVaAccountNumber(profile.bitnobVirtualAccount.account_number)
            if (vaBalance) setNgnBalance(Number(vaBalance.available || 0))
          } else {
            setNgnBalance(0)
          }
        }

        if (solanaData) {
          const [balances, activity] = solanaData
          if (balances) {
            const tokenList: TokenBalance[] = []
            for (const b of balances) {
              const logo = solanaApi.getTokenLogo(b.mint)
              tokenList.push({
                symbol: b.symbol,
                name: logo?.name || b.symbol,
                logoURI: logo?.logoURI || '',
                amount: b.amount,
              })
            }
            setTokenBalances(tokenList)
          }
          if (activity) setWeb3Txs(activity.map((a: ActivityItem) => onchainToUnified(a)))
        }

        if (hasSession) {
          setVirtualTxs((current) => mergeUnified(
            serverTxs === null ? current.filter((tx) => tx.source === 'server') : (serverTxs as any[]).map(serverTxToUnified),
            vaTxs === null ? current.filter((tx) => tx.source === 'va') : (vaTxs as any[]).map(vaTxToUnified),
          ))
        }

        if (p) setPrices(p)
        setNgnRate(rate)
      } catch (e: any) {
        if (mounted && showPageLoader) setError(e?.message || 'Failed to load wallet data')
      } finally {
        if (skeletonTimeout !== undefined) window.clearTimeout(skeletonTimeout)
        refreshInProgress = false
        if (mounted) {
          if (showPageLoader) {
            setLoading(false)
            setRefreshing(false)
          } else setRefreshing(false)
        }
      }
    }
    void load(true)
    const interval = window.setInterval(() => { void load(false) }, 60_000)
    return () => {
      mounted = false
      window.clearInterval(interval)
    }
  }, [token, isAuthenticated, fetchProfile, privyUser?.walletAddress, account?.walletAddress])

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <SquareMorphLoader label="Loading your wallet…" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
        <h2 className="text-red-600 font-semibold mb-2">Error loading wallet</h2>
        <p className="text-sm text-gray-600 mb-4">{error}</p>
        <button onClick={() => logout()} className="text-sm text-black underline">Log out</button>
      </div>
    )
  }

  const usdcBalance = tokenBalances.find(t => t.symbol === 'USDC')?.amount || 0
  const usdtBalance = tokenBalances.find(t => t.symbol === 'USDT')?.amount || 0
  const usdcLogo = tokenBalances.find(t => t.symbol === 'USDC')?.logoURI || COINGECKO_LOGOS.USDC
  // Use the same known-good Tether artwork as the wallet's stablecoin picker;
  // token metadata can contain a stale or unavailable logoURI.
  const usdtLogo = COINGECKO_LOGOS.USDT
  const usdcUsd = usdcBalance * prices.usdc
  const usdtUsd = usdtBalance * prices.usdt
  const totalUsd = usdcUsd + usdtUsd
  const fmtUsd = (v: number) => `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const fmtNgn = (v: number) => `₦${(v * ngnRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const fxNote = `FX ₦${ngnRate.toLocaleString(undefined, { maximumFractionDigits: 0 })}/USD`

  const dayKey = (iso: string) => {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const dailyActivity = new Map<string, { date: string; web3: number; virtual: number }>()
  for (const t of web3Txs) {
    const key = dayKey(t.date)
    if (!key) continue
    const entry = dailyActivity.get(key) || { date: key, web3: 0, virtual: 0 }
    entry.web3 += 1
    dailyActivity.set(key, entry)
  }
  for (const t of virtualTxs) {
    const key = dayKey(t.date)
    if (!key) continue
    const entry = dailyActivity.get(key) || { date: key, web3: 0, virtual: 0 }
    entry.virtual += 1
    dailyActivity.set(key, entry)
  }
  const chartData = [...dailyActivity.values()].sort((a, b) => a.date.localeCompare(b.date))

  return (
    <div className="bg-white text-black">
      <main className="w-full px-4 py-5 sm:px-6 sm:py-6">
        <div className="mb-6 sm:mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-2">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-black mb-2">Dashboard</h1>
              <p className="text-sm text-gray-500">Welcome back to your Zero Wallet</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="px-2 py-1 rounded bg-gray-100 text-xs text-gray-600 max-w-full truncate">
                Privy: {privyUser?.email || '—'}
              </span>
          {!isAuthenticated && (
                <button
                  onClick={onOpenZerospendSetup}
                  className="bg-green-800 text-white px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap hover:bg-green-900 transition-colors"
                >
                  Setup ZeroSpend
                </button>
              )}
            </div>
          </div>
          {isAuthenticated && !account?.bitnobVirtualAccount?.account_number && (
            <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100">
                  <AlertTriangle size={20} className="text-amber-600" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-snug text-black">Complete KYC to get a Spend Virtual Account</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-amber-900/70 sm:text-sm">
                    Verify your identity to receive a Bitnob virtual account for Naira deposits and withdrawals.
                  </p>
                </div>
              </div>
              <button
                onClick={() => navigate('/settings?tab=complete-kyc')}
                className="h-10 w-full shrink-0 rounded-xl bg-amber-600 px-5 text-sm font-medium text-white transition-colors hover:bg-amber-700 sm:w-auto"
              >
                Complete KYC
              </button>
            </div>
          )}
          {!isAuthenticated && (
            <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-green-100 bg-green-50 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
                <img src={safeImg} alt="Safe" className="h-11 w-11 shrink-0 rounded-full object-cover sm:h-14 sm:w-14" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-snug text-black">Set up your ZeroSpend account</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-green-900/70 sm:text-sm">Connect ZeroSpend to send, receive and hold Naira.</p>
                </div>
              </div>
              <button
                onClick={onOpenZerospendSetup}
                className="h-10 w-full shrink-0 rounded-xl bg-primary px-5 text-sm font-medium text-white transition-colors hover:bg-primary/90 sm:w-auto"
              >
                Set up account
              </button>
            </div>
          )}
        </div>

        <div className="flex lg:grid lg:grid-cols-4 gap-4 mb-6 sm:mb-8 overflow-x-auto lg:overflow-visible snap-x snap-mandatory">
          <div className="shrink-0 basis-full lg:basis-auto snap-start">
            <WalletBalanceCard
              balance={usdcBalance.toFixed(2)}
              fiatBalance={fmtNgn(usdcUsd)}
              fiatLabel={`≈ ${fmtUsd(usdcUsd)} · ${fxNote}`}
              symbol="USDC"
              logo={usdcLogo}
              showFiat={showNgn}
              onToggleFiat={() => setShowNgn((v) => !v)}
              refreshing={refreshing}
            />
          </div>
          <div className="shrink-0 basis-full lg:basis-auto snap-start">
            <WalletBalanceCard
              balance={usdtBalance.toFixed(2)}
              fiatBalance={fmtNgn(usdtUsd)}
              fiatLabel={`≈ ${fmtUsd(usdtUsd)} · ${fxNote}`}
              symbol="USDT"
              logo={usdtLogo}
              showFiat={showNgn}
              refreshing={refreshing}
            />
          </div>
          <div className="shrink-0 basis-full lg:basis-auto snap-start bg-green-800 text-white rounded-xl p-5 sm:p-6">
            <p className="text-sm text-gray-300 mb-2">Wallet Value</p>
            <p className="text-2xl sm:text-3xl font-bold tabular-nums">
              {showNgn ? fmtNgn(totalUsd) : fmtUsd(totalUsd)}
            </p>
            <p className="text-xs text-gray-400 mt-2">
              {showNgn ? `≈ ${fmtUsd(totalUsd)} · ${fxNote}` : 'USDC + USDT'}
            </p>
          </div>
          <div className="shrink-0 basis-full lg:basis-auto snap-start">
            <NairaBalanceCard balance={`₦${ngnBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}`} accountNumber={vaAccountNumber} refreshing={refreshing} />
          </div>
        </div>

        <section className="mb-6 rounded-2xl border border-gray-200 bg-white p-3.5 shadow-sm lg:hidden" aria-label="Quick actions">
          <p className="mb-3 px-1 text-sm font-semibold text-gray-900">Quick actions</p>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Send token', icon: Send, to: '/wallet?action=send-token' },
              { label: 'Buy', icon: ArrowDownToLine, to: '/ramp?mode=buy' },
              { label: 'Sell', icon: ArrowLeftRight, to: '/ramp?mode=sell' },
              { label: 'Send Naira', icon: CreditCard, to: '/wallet?action=send-naira' },
              { label: 'Receive USDC', icon: Wallet, to: '/receive' },
              { label: 'Bills', icon: FileText, to: '/bills' },
            ].map(({ label, icon: Icon, to }) => (
              <button
                key={label}
                type="button"
                onClick={() => navigate(to)}
                className="flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-xl border border-gray-100 bg-white px-1.5 py-2 text-center text-[11px] font-medium text-gray-700 transition hover:border-green-200 hover:bg-green-50 hover:text-green-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700"
              >
                <Icon size={17} strokeWidth={1.9} className="text-green-800" aria-hidden />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="space-y-6">
          <ActivityChart data={chartData} />
          <TransactionTable web3Txs={web3Txs.slice(0, 50)} virtualTxs={virtualTxs.slice(0, 50)} refreshing={refreshing} />
        </div>

      </main>
    </div>
  )
}
