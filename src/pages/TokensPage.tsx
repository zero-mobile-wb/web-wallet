import { useEffect, useState } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { mapPrivyUser, isSolanaAddress } from '../lib/privy.tsx'
import { useAuth } from '../contexts/AuthContext'
import { solanaApi } from '../services/solana'

type Token = {
  mint: string
  symbol: string
  amount: number
  logoURI?: string
}

function RowSkeleton() {
  return (
    <div className="flex items-center justify-between p-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-full bg-gray-200 animate-pulse shrink-0" />
        <div className="min-w-0 space-y-2">
          <div className="h-3 w-20 bg-gray-200 rounded animate-pulse" />
          <div className="h-2.5 w-16 bg-gray-100 rounded animate-pulse" />
        </div>
      </div>
      <div className="h-3 w-16 bg-gray-200 rounded animate-pulse shrink-0 ml-3" />
    </div>
  )
}

export default function TokensPage() {
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const { account } = useAuth()
  const address = isSolanaAddress(privyUser?.walletAddress)
    ? privyUser!.walletAddress!
    : isSolanaAddress(account?.walletAddress)
      ? account!.walletAddress!
      : ''

  const [sol, setSol] = useState(0)
  const [tokens, setTokens] = useState<Token[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    setLoading(true)
    ;(async () => {
      if (!address) {
        if (mounted) setLoading(false)
        return
      }
      const [solBal, all] = await Promise.all([
        solanaApi.getSolBalance(address),
        solanaApi.getAllTokenBalances(address),
      ])
      if (!mounted) return
      setSol(solBal)
      setTokens(all.map((t) => ({
        mint: t.mint,
        symbol: t.symbol,
        amount: t.amount,
        logoURI: solanaApi.getTokenLogo(t.mint)?.logoURI,
      })))
      setLoading(false)
    })()
    return () => {
      mounted = false
    }
  }, [address])

  return (
    <main className="w-full px-6 py-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-black mb-1">Tokens</h1>
        <p className="text-sm text-gray-500">All assets held in your self-custody wallet</p>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
        {loading ? (
          <>
            <RowSkeleton />
            <RowSkeleton />
            <RowSkeleton />
            <RowSkeleton />
          </>
        ) : (
          <>
            <div className="flex items-center justify-between p-4">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png"
                  alt="Solana"
                  className="w-9 h-9 rounded-full ring-1 ring-black/5 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-black">Solana</p>
                  <p className="text-[10px] text-gray-400 uppercase tracking-wider">SOL</p>
                </div>
              </div>
              <span className="text-sm font-medium text-black tabular-nums shrink-0 ml-3">
                {sol.toLocaleString(undefined, { maximumFractionDigits: 6 })} SOL
              </span>
            </div>

            {tokens.length === 0 && (
              <div className="p-8 text-sm text-gray-500 text-center">No SPL tokens in this wallet yet</div>
            )}

            {tokens.map((t) => (
              <div key={t.mint} className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3 min-w-0">
                  {t.logoURI ? (
                    <img src={t.logoURI} alt={t.symbol} className="w-9 h-9 rounded-full ring-1 ring-black/5 shrink-0" />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-gray-100 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-black truncate">{t.symbol}</p>
                    <p className="text-[10px] text-gray-400 font-mono truncate">{t.mint.slice(0, 4)}…{t.mint.slice(-4)}</p>
                  </div>
                </div>
                <span className="text-sm font-medium text-black tabular-nums shrink-0 ml-3">
                  {t.amount.toLocaleString(undefined, { maximumFractionDigits: 6 })} {t.symbol}
                </span>
              </div>
            ))}
          </>
        )}
      </div>
    </main>
  )
}