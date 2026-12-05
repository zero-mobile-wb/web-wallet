import { useState, useCallback, useEffect } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { mapPrivyUser } from '../../../lib/privy'
import { solanaApi } from '../../../services/solana'
import type { SelectedToken } from '../types'

export function useTokenBalances() {
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const [tokens, setTokens] = useState<SelectedToken[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!privyUser?.walletAddress) {
      setTokens([])
      setLoading(false)
      return
    }
    try {
      setLoading(true)
      // Fetch native SOL balance + all SPL token balances in parallel
      const [solBalance, splBalances] = await Promise.all([
        solanaApi.getSolBalance(privyUser.walletAddress),
        solanaApi.getTokenBalances(privyUser.walletAddress),
      ])

      const tokenList: SelectedToken[] = []

      // Add SOL first if balance > 0
      if (solBalance && solBalance.amount > 0) {
        const logo = solanaApi.getTokenLogo(solBalance.mint)
        tokenList.push({
          mint: solBalance.mint,
          symbol: solBalance.symbol,
          name: logo?.name || solBalance.symbol,
          logoURI: logo?.logoURI || '',
          decimals: solBalance.decimals,
          balance: solBalance.amount,
          uiAmount: solBalance.amount,
          amount: '',
        })
      }

      // Add all SPL tokens
      for (const b of splBalances) {
        const logo = solanaApi.getTokenLogo(b.mint)
        tokenList.push({
          mint: b.mint,
          symbol: b.symbol,
          name: logo?.name || b.symbol,
          logoURI: logo?.logoURI || '',
          decimals: b.decimals,
          balance: b.amount,
          uiAmount: b.amount,
          amount: '',
        })
      }

      setTokens(tokenList)
    } catch (e: any) {
      setError(e?.message || 'Failed to load token balances')
    } finally {
      setLoading(false)
    }
  }, [privyUser?.walletAddress])

  useEffect(() => {
    load()
  }, [load])

  return { tokens, loading, error, refetch: load }
}
