import { useEffect, useState } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { mapPrivyUser, isSolanaAddress } from '../lib/privy.tsx'
import { useLayout } from '../lib/layout'
import { useAuth } from '../contexts/AuthContext'
import { zerospendApi } from '../services/zerospend'
import { solanaApi, coingeckoApi, type ActivityItem } from '../services/solana'
import WalletBalanceCard from '../components/dashboard/WalletBalanceCard'
import NairaBalanceCard from '../components/dashboard/NairaBalanceCard'
import TransactionTable from '../components/dashboard/TransactionTable'
import safeImg from '../assets/safe.png'
import ActivityChart from '../components/dashboard/ActivityChart'
import DashboardSkeleton from '../components/dashboard/DashboardSkeleton'

type TokenBalance = {
  symbol: string
  name: string
  logoURI: string
  amount: number
}

export type TxRow = {
  label: string
  amount: string
  type: 'in' | 'out'
  date: string
  sublabel?: string
}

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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      try {
        setLoading(true)
        if (token && isAuthenticated) {
          let profile: any = null
          try {
            profile = await fetchProfile(token)
          } catch { /* profile fetch failed */ }
          if (mounted && profile) {
            // Prefer this VA's balance (sum of its completed transactions) when
            // a Bitnob VA exists. Bitnob has no per-VA balance, so the server
            // derives it; fall back to the user's credited balanceNGN.
            if (profile.bitnobVirtualAccount?.account_number) {
              if (mounted) setVaAccountNumber(profile.bitnobVirtualAccount.account_number)
              try {
                const vaBal = await zerospendApi.vaBalance(token)
                if (mounted) setNgnBalance(vaBal.available || 0)
              } catch {
                if (mounted) setNgnBalance(0)
              }
            } else {
              setNgnBalance(0)
            }
          }

          // Only query Solana RPC with a real Solana address — a stale EVM
          // address saved earlier would silently return zero everything.
          const walletAddress = isSolanaAddress(privyUser?.walletAddress)
            ? privyUser!.walletAddress
            : isSolanaAddress(account?.walletAddress)
              ? account!.walletAddress
              : undefined
          if (walletAddress) {
            // Balances and activity in parallel — a slow token-account call
            // must not block the activity list (and vice versa).
            const [balances, activity] = await Promise.all([
              solanaApi.getTokenBalances(walletAddress),
              solanaApi.getRecentActivity(walletAddress, 10),
            ])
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
            if (mounted) {
              setTokenBalances(tokenList)
              setWeb3Txs(activity.map((a: ActivityItem) => ({
                label: a.label,
                amount: a.amount,
                type: a.type,
                date: a.date,
                sublabel: a.signature ? `${a.signature.slice(0, 4)}…${a.signature.slice(-4)}` : undefined,
              })))
            }
          }

          const serverTxs = await zerospendApi.transactions(token, 50)
          if (mounted) {
            const virtual: TxRow[] = []
            for (const t of serverTxs) {
              const amountStr = t.amount != null
                ? `${t.currency === 'NGN' ? '₦' : ''}${Number(t.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}${t.currency && t.currency !== 'NGN' ? ` ${t.currency}` : ''}`
                : '—'
              const row: TxRow = {
                label: '',
                amount: amountStr,
                type: t.direction === 'in' ? 'in' : 'out',
                date: t.createdAt,
              }
              switch (t.kind) {
                case 'onramp':
                  row.label = `Deposit ${t.asset?.toUpperCase() || 'NGN'}`
                  break
                case 'offramp':
                  row.label = t.asset === 'NGN' ? 'Withdrawn from Virtual Account' : `Offramp ${t.asset?.toUpperCase() || 'USDC'}`
                  break
                case 'va':
                  row.label = 'NGN Received (Bitnob VA)'
                  row.sublabel = t.reference || t.details?.accountNumber || undefined
                  break
                case 'send':
                  row.label = t.details?.bankName ? `To ${t.details.bankName}` : 'NGN Transfer'
                  row.sublabel = t.details?.accountNumber || undefined
                  break
                case 'card':
                  row.label = t.direction === 'in' ? 'Card Top-up' : 'Card Spend'
                  break
                default:
                  row.label = t.kind.charAt(0).toUpperCase() + t.kind.slice(1)
              }
              virtual.push(row)
            }
            setVirtualTxs(virtual.slice(0, 10))
          }

          // Bitnob VA transactions — deposits and withdrawals, merged with
          // server transactions and sorted by date so the latest always shows.
          if (profile && profile.bitnobVirtualAccount?.account_number) {
            try {
              const vaTxs = await zerospendApi.vaTransactions(token, 20)
              if (mounted) {
                const vaRows: TxRow[] = vaTxs.map((t: any) => {
                  const isDebit = String(t.type || '').toLowerCase() === 'debit' || String(t.type || '').toLowerCase() === 'withdrawal'
                  return {
                    label: isDebit ? 'Withdrawn from Virtual Account' : 'NGN Received (Bitnob VA)',
                    amount: `₦${Number(t.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
                    type: isDebit ? 'out' : 'in',
                    date: t.createdAt,
                    sublabel: t.reference || profile.bitnobVirtualAccount?.account_number || undefined,
                  }
                })
                setVirtualTxs(prev => {
                  const combined = [...prev, ...vaRows]
                  const seen = new Set<string>()
                  const deduped = combined.filter(r => {
                    if (!r.sublabel || seen.has(r.sublabel)) return false
                    seen.add(r.sublabel)
                    return true
                  })
                  return deduped
                    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                    .slice(0, 10)
                })
              }
            } catch { /* best-effort */ }
          }
        }

        const p = await coingeckoApi.getPrices()
        if (mounted) setPrices(p)
      } catch (e: any) {
        setError(e?.message || 'Failed to load wallet data')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [token, isAuthenticated, fetchProfile, privyUser?.walletAddress, account?.walletAddress])

  if (loading) {
    return <DashboardSkeleton />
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
  const usdtLogo = tokenBalances.find(t => t.symbol === 'USDT')?.logoURI || COINGECKO_LOGOS.USDT
  const totalUsd = usdcBalance * prices.usdc + usdtBalance * prices.usdt

  const chartData = [...web3Txs, ...virtualTxs].slice(0, 10).map((t, i) => ({
    value: Number(t.amount.replace(/[^0-9.]/g, '')) || 0,
    label: `T${i + 1}`,
  }))

  return (
    <div className="min-h-screen bg-white text-black">
      <main className="w-full px-4 py-6 sm:px-6">
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-2">
            <div>
              <h1 className="text-2xl font-bold text-black mb-2">Dashboard</h1>
              <p className="text-sm text-gray-500">Welcome back to your Zero Wallet</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="px-2 py-1 rounded bg-gray-100 text-xs text-gray-600 max-w-full truncate">
                Privy: {privyUser?.email || '—'}
              </span>
          {!isAuthenticated && (
                <button
                  onClick={onOpenZerospendSetup}
                  className="bg-green-800 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-green-900 transition-colors"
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

        <div className="flex lg:grid lg:grid-cols-4 gap-4 mb-8 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0 snap-x snap-mandatory">
          <div className="shrink-0 basis-full lg:basis-auto snap-start">
            <WalletBalanceCard
              balance={usdcBalance.toFixed(2)}
              symbol="USDC"
              logo={usdcLogo}
            />
          </div>
          <div className="shrink-0 basis-full lg:basis-auto snap-start">
            <WalletBalanceCard
              balance={usdtBalance.toFixed(2)}
              symbol="USDT"
              logo={usdtLogo}
            />
          </div>
          <div className="shrink-0 basis-full lg:basis-auto snap-start bg-green-800 text-white rounded-xl p-6">
            <p className="text-sm text-gray-300 mb-2">Wallet Value</p>
            <p className="text-3xl font-bold">${totalUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
            <p className="text-xs text-gray-400 mt-2">USDC + USDT</p>
          </div>
          <div className="shrink-0 basis-full lg:basis-auto snap-start">
            <NairaBalanceCard balance={`₦${ngnBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}`} accountNumber={vaAccountNumber} />
          </div>
        </div>

        <div className="space-y-6">
          <ActivityChart data={chartData} />
          <TransactionTable web3Txs={web3Txs} virtualTxs={virtualTxs} />
        </div>

      </main>
    </div>
  )
}