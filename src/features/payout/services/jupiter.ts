import type { SPLToken, TokenValidationResult } from '../types'
import { MIN_TOKEN_VALUE_USD } from '../types'


const JUPITER_API = 'https://quote-api.jup.ag/v6'
const JUPITER_TOKEN_API = 'https://api.jup.ag/tokens/v2'
const API_KEY = import.meta.env.VITE_JUPITER_API_KEY

// Fallback common SPL tokens when API is unreachable
const FALLBACK_TOKENS: SPLToken[] = [
  { mint: 'So11111111111111111111111111111111111111112', symbol: 'SOL', name: 'Wrapped SOL', logoURI: '', decimals: 9, balance: 0, uiAmount: 0 },
  { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', logoURI: '', decimals: 6, balance: 0, uiAmount: 0 },
  { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT', name: 'Tether USD', logoURI: '', decimals: 6, balance: 0, uiAmount: 0 },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter', logoURI: '', decimals: 6, balance: 0, uiAmount: 0 },
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk', logoURI: '', decimals: 5, balance: 0, uiAmount: 0 },
  { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', logoURI: '', decimals: 6, balance: 0, uiAmount: 0 },
]

function headers() {
  return {
    'Content-Type': 'application/json',
    ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
  }
}

async function fetchWithTimeout(url: string, opts: RequestInit, ms = 15000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    const res = await fetch(url, { ...opts, signal: controller.signal })
    return res
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchJupiterTokens(): Promise<SPLToken[]> {
  try {
    const res = await fetchWithTimeout(
      `${JUPITER_TOKEN_API}/tag?query=verified`,
      { headers: headers() },
      15000
    )
    if (res.ok) {
      const data = await res.json()
      return data.map((t: any) => ({
        mint: t.id || t.address || t.mint,
        symbol: t.symbol,
        name: t.name,
        logoURI: t.icon || t.logoURI || '',
        decimals: t.decimals || 9,
        balance: 0,
        uiAmount: 0,
      }))
    }
  } catch (e) {
    console.warn('[Jupiter] Tag API failed:', e instanceof Error ? e.message : e)
  }
  return FALLBACK_TOKENS
}

export async function getJupiterPriceByMint(mint: string): Promise<number | null> {
  try {
    const res = await fetchWithTimeout(
      `${JUPITER_TOKEN_API}/search?query=${encodeURIComponent(mint)}`,
      { headers: headers() },
      10000
    )
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data) && data.length > 0) {
        const exact = data.find((t: any) => (t.id || t.address || t.mint) === mint)
        const token = exact || data[0]
        const price = token?.usdPrice
        if (price != null) return Number(price)
      }
    }
  } catch (e) {
    console.warn('[Jupiter] Price fetch failed:', e instanceof Error ? e.message : e)
  }
  return null
}

export async function searchJupiterTokens(query: string): Promise<SPLToken[]> {
  // Try Jupiter V2 search API first
  try {
    const res = await fetchWithTimeout(
      `${JUPITER_TOKEN_API}/search?query=${encodeURIComponent(query)}`,
      { headers: headers() },
      10000
    )
    if (res.ok) {
      const data = await res.json()
      return data.map((t: any) => ({
        mint: t.id || t.address || t.mint,
        symbol: t.symbol,
        name: t.name,
        logoURI: t.icon || t.logoURI || '',
        decimals: t.decimals || 9,
        balance: 0,
        uiAmount: 0,
      }))
    }
  } catch (e) {
    console.warn('[Jupiter] Search API failed:', e instanceof Error ? e.message : e)
  }

  // Fallback: filter local common tokens
  const q = query.toLowerCase()
  return FALLBACK_TOKENS.filter(
    t => t.symbol.toLowerCase().includes(q) || t.name.toLowerCase().includes(q)
  )
}

export async function getQuote(inputMint: string, outputMint: string, amount: number, slippageBps = 300, signal?: AbortSignal) {
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: amount.toString(),
    slippageBps: slippageBps.toString(),
    onlyDirectRoutes: 'false',
    asLegacyTransaction: 'false',
  })
  const res = await fetchWithTimeout(`${JUPITER_API}/quote?${params}`, { headers: headers(), signal }, 10000)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err?.error || `Quote failed (${res.status})`)
  }
  return res.json()
}

export async function getSwapTransaction(quoteResponse: any, userPublicKey: string) {
  const res = await fetch(`${JUPITER_API}/swap`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      quoteResponse,
      userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: 'auto',
    }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err?.error || `Swap tx failed (${res.status})`)
  }
  return res.json()
}

export async function validateTokenForPayout(
  mint: string,
  uiAmount: number,
  decimals: number,
  usdcPrice: number,
  signal?: AbortSignal
): Promise<TokenValidationResult> {
  const rawAmount = Math.floor(uiAmount * 10 ** decimals)
  const usdValue = uiAmount * usdcPrice

  if (usdValue < MIN_TOKEN_VALUE_USD) {
    return { mint, valid: false, routeExists: false, priceImpactPct: 0, usdValue, usdcOutAmount: 0, error: `Minimum $${MIN_TOKEN_VALUE_USD} per token` }
  }

  try {
    const quote = await getQuote(mint, 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', rawAmount, 300, signal)
    const priceImpactPct = quote.priceImpactPct ?? 0
    const usdcOutAmount = Number(quote.outAmount) / 1e6

    if (priceImpactPct > 3) {
      return { mint, valid: false, routeExists: true, priceImpactPct, usdValue, usdcOutAmount, error: `Price impact ${priceImpactPct.toFixed(1)}% exceeds 3%` }
    }

    return { mint, valid: true, routeExists: true, priceImpactPct, usdValue, usdcOutAmount }
  } catch (e: any) {
    return { mint, valid: false, routeExists: false, priceImpactPct: 0, usdValue, usdcOutAmount: 0, error: e?.message || 'No route to USDC' }
  }
}

export async function buildSwapTransactions(
  tokens: Array<{ mint: string; amount: number; decimals: number }>,
  userPublicKey: string
) {
  const swaps = []
  for (const t of tokens) {
    const rawAmount = Math.floor(t.amount * 10 ** t.decimals)
    const quote = await getQuote(t.mint, 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', rawAmount)
    const swapRes = await getSwapTransaction(quote, userPublicKey)
    swaps.push({
      mint: t.mint,
      swapTransaction: swapRes.swapTransaction,
      usdcOut: Number(quote.outAmount) / 1e6,
    })
  }
  return swaps
}
