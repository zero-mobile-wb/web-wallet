import { useState, useCallback } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { initiatePayout, getPayoutStatus } from '../services/flipeetClient'
import { buildSwapTransactions } from '../services/jupiter'
import type { SelectedToken, PayoutInitiateRequest, PayoutStatus, PayoutQuote } from '../types'
import { MIN_TOKEN_VALUE_USD } from '../types'

export function usePayoutFlow() {
  const { user: realPrivyUser } = usePrivy()
  const [step, setStep] = useState<'select' | 'quote' | 'confirm' | 'swapping' | 'depositing' | 'done' | 'error'>('select')
  const [quote, setQuote] = useState<PayoutQuote | null>(null)
  const [reference, setReference] = useState<string>('')
  const [depositAddress, setDepositAddress] = useState<string>('')
  const [status, setStatus] = useState<PayoutStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [polling, setPolling] = useState(false)

  const startPolling = useCallback((ref: string) => {
    setPolling(true)
    const interval = setInterval(async () => {
      try {
        const s = await getPayoutStatus(ref)
        setStatus(s)
        if (s.status === 'sent' || s.status === 'failed' || s.status === 'refunded') {
          clearInterval(interval)
          setPolling(false)
          setStep(s.status === 'sent' ? 'done' : 'error')
        }
      } catch {
        // ignore poll errors
      }
    }, 3000)
    return () => clearInterval(interval)
  }, [])

  const generateQuote = useCallback(async (tokens: SelectedToken[]) => {
    setError(null)
    try {
      const validTokens = tokens.filter(t => t.amount && parseFloat(t.amount) > 0)
      if (validTokens.length === 0) throw new Error('Select at least one token')

      const swapTxs = await buildSwapTransactions(
        validTokens.map(t => ({ mint: t.mint, amount: parseFloat(t.amount), decimals: t.decimals })),
        realPrivyUser?.wallet?.address || ''
      )

      const totalUsdc = swapTxs.reduce((sum, s) => sum + s.usdcOut, 0)
      if (totalUsdc < MIN_TOKEN_VALUE_USD) throw new Error(`Total must be at least $${MIN_TOKEN_VALUE_USD}`)

      const flipeetRate = 1500 // placeholder, will come from server
      setQuote({
        tokens: swapTxs.map(s => ({ mint: s.mint, symbol: '', amountIn: 0, usdcOut: s.usdcOut, swapTx: s.swapTransaction })),
        totalUsdc,
        estimatedNgn: totalUsdc * flipeetRate,
        flipeetRate,
        valid: true,
        errors: [],
      })
      setStep('quote')
    } catch (e: any) {
      setError(e?.message || 'Failed to generate quote')
    }
  }, [realPrivyUser?.wallet?.address])

  const initiate = useCallback(async (request: { totalUsdc: number; recipient: PayoutInitiateRequest['recipient']; reference: string }) => {
    if (!quote) return
    setError(null)
    setStep('swapping')
    try {
      const res = await initiatePayout(request)
      setReference(res.reference)
      setDepositAddress(res.depositAddress)
      setStep('depositing')
    } catch (e: any) {
      setError(e?.message || 'Failed to initiate payout')
      setStep('error')
    }
  }, [quote])

  const executeSwapsAndDeposit = useCallback(async () => {
    if (!quote || !depositAddress) return
    try {
      // TODO: Sign and send swap transactions, then transfer USDC to depositAddress
      // For now, just start polling
      const cleanup = startPolling(reference)
      return cleanup
    } catch (e: any) {
      setError(e?.message || 'Swap/deposit failed')
      setStep('error')
    }
  }, [quote, depositAddress, reference, startPolling])

  const retry = useCallback(async () => {
    if (!reference) return
    setError(null)
    setStep('depositing')
    try {
      const res = await initiatePayout({ totalUsdc: quote!.totalUsdc, recipient: { accountNumber: '', bankCode: '', bankName: '', name: '' }, reference })
      setDepositAddress(res.depositAddress)
      startPolling(reference)
    } catch (e: any) {
      setError(e?.message || 'Retry failed')
      setStep('error')
    }
  }, [reference, quote, startPolling])

  return {
    step,
    setStep,
    quote,
    reference,
    depositAddress,
    status,
    error,
    polling,
    generateQuote,
    initiate,
    executeSwapsAndDeposit,
    retry,
  }
}