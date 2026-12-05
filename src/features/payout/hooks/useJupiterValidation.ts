import { useState, useCallback, useEffect, useRef } from 'react'
import { validateTokenForPayout, getTokenPrices, mapMintToCoinGeckoId } from '../services'
import type { SelectedToken, TokenValidationResult } from '../types'

export function useJupiterValidation(tokens: SelectedToken[]) {
  const [validations, setValidations] = useState<Record<string, TokenValidationResult>>({})
  const [loading, setLoading] = useState<Record<string, boolean>>({})
  const [prices, setPrices] = useState<Record<string, number>>({})
  const abortControllers = useRef<Map<string, AbortController>>(new Map())

  // Fetch prices whenever tokens change
  useEffect(() => {
    const ids = tokens.map(t => mapMintToCoinGeckoId(t.mint)).filter(Boolean) as string[]
    if (ids.length === 0) return
    getTokenPrices(ids).then(data => {
      const mapped: Record<string, number> = {}
      for (const t of tokens) {
        const id = mapMintToCoinGeckoId(t.mint)
        if (id && data[id]?.usd) mapped[t.mint] = data[id].usd
      }
      setPrices(mapped)
    })
  }, [tokens])

  const validate = useCallback(async (token: SelectedToken, signal?: AbortSignal) => {
    const price = prices[token.mint] || 1
    setLoading(prev => ({ ...prev, [token.mint]: true }))
    try {
      // Use the user-entered amount, not the balance (uiAmount)
      const amount = parseFloat(token.amount) || 0

      // Insufficient balance check before hitting Jupiter API
      if (amount > token.uiAmount) {
        setValidations(prev => ({ ...prev, [token.mint]: { mint: token.mint, valid: false, routeExists: false, priceImpactPct: 0, usdValue: 0, usdcOutAmount: 0, error: `Insufficient balance (${token.uiAmount.toFixed(4)} ${token.symbol} available)` } }))
        setLoading(prev => ({ ...prev, [token.mint]: false }))
        return
      }

      const result = await validateTokenForPayout(token.mint, amount, token.decimals, price, signal)
      if (!signal?.aborted) {
        setValidations(prev => ({ ...prev, [token.mint]: result }))
      }
    } catch (e: any) {
      if (e?.name === 'AbortError') return
      if (!signal?.aborted) {
        const friendlyMsg = e?.message?.includes('fetch') || e?.message?.includes('Failed to fetch')
          ? 'Failed to fetch price data — check your connection'
          : e?.message || 'Validation failed'
        setValidations(prev => ({ ...prev, [token.mint]: { mint: token.mint, valid: false, routeExists: false, priceImpactPct: 0, usdValue: 0, usdcOutAmount: 0, error: friendlyMsg } }))
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(prev => ({ ...prev, [token.mint]: false }))
      }
    }
  }, [prices])

  // Debounced validation on amount change — cancels in-flight requests
  useEffect(() => {
    // Cancel all in-flight validations
    abortControllers.current.forEach((ctrl, mint) => {
      ctrl.abort()
      abortControllers.current.delete(mint)
    })

    const timeoutId = setTimeout(() => {
      for (const token of tokens) {
        if (token.amount && parseFloat(token.amount) > 0) {
          const ctrl = new AbortController()
          abortControllers.current.set(token.mint, ctrl)
          validate(token, ctrl.signal)
        }
      }
    }, 500)

    return () => clearTimeout(timeoutId)
  }, [tokens, validate])

  return { validations, loading, validating: loading, prices }
}
