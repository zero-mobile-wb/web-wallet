import { env } from '../lib/env'

const RPC = env.rpcFastUrl
// Some load-balanced RPC nodes return empty signature history for certain
// accounts, so fall back to the public mainnet endpoint when needed.
const RPC_ENDPOINTS = [RPC, 'https://api.mainnet-beta.solana.com'].filter(Boolean) as string[]

async function rpcPost(url: string, method: string, params: any): Promise<any> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const data = await res.json()
  return data?.error ? null : data?.result
}

// Try each endpoint and return the first non-empty result (for signatures).
async function rpcSignatures(address: string, limit: number): Promise<any[]> {
  for (const url of RPC_ENDPOINTS) {
    try {
      const result = await rpcPost(url, 'getSignaturesForAddress', [address, { limit, commitment: 'confirmed' }])
      if (Array.isArray(result) && result.length > 0) return result
    } catch (e) {
      console.error('[Solana] getSignatures failed on', url, e)
    }
  }
  return []
}

// getTransaction with endpoint fallback (returns null if unavailable everywhere).
async function rpcTransaction(signature: string): Promise<any> {
  for (const url of RPC_ENDPOINTS) {
    try {
      const result = await rpcPost(url, 'getTransaction', [
        signature,
        { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 100 },
      ])
      if (result?.meta) return result
    } catch (e) {
      console.error('[Solana] getTransaction failed on', url, e)
    }
  }
  return null
}

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'

interface TokenBalance {
  mint: string
  symbol: string
  decimals: number
  amount: number      // human-readable amount
  uiAmountString: string
}

interface TokenLogo {
  symbol: string
  name: string
  logoURI: string
}

export interface ActivityItem {
  label: string
  amount: string
  type: 'in' | 'out'
  date: string
  signature?: string
}

const KNOWN_TOKENS: Record<string, TokenLogo> = {
  '11111111111111111111111111111111': {
    symbol: 'SOL',
    name: 'Solana',
    logoURI: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png',
  },
  [USDC_MINT]: {
    symbol: 'USDC',
    name: 'USD Coin',
    logoURI: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png',
  },
  [USDT_MINT]: {
    symbol: 'USDT',
    name: 'Tether USD',
    logoURI: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB/logo.png',
  },
}

export const solanaApi = {
  // Fetch native SOL balance
  getSolBalance: async (owner: string): Promise<TokenBalance | null> => {
    if (!owner) return null
    try {
      const res = await fetch(RPC, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getBalance',
          params: [owner, { commitment: 'confirmed' }],
        }),
      })
      const data = await res.json()
      const lamports = data?.result?.value
      if (lamports == null) return null
      return {
        mint: '11111111111111111111111111111111',
        symbol: 'SOL',
        decimals: 9,
        amount: lamports / 1e9,
        uiAmountString: (lamports / 1e9).toFixed(9),
      }
    } catch (e) {
      console.error('[Solana] Failed to fetch SOL balance:', e)
      return null
    }
  },

  // Fetch ALL SPL token balances (Token program + Token-2022), not just USDC/USDT
  getTokenBalances: async (owner: string): Promise<TokenBalance[]> => {
    if (!owner) return []

    // Fetch both SPL Token and Token-2022 program accounts
    const programs = [
      'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      'TokenzQdBNbBqPfTXRY523pjjQPfVyt6h2yYJY8C34v', // Token-2022
    ]

    const allAccounts: any[] = []
    for (const programId of programs) {
      try {
        const res = await fetch(RPC, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getTokenAccountsByOwner',
            params: [owner, { programId }, { encoding: 'jsonParsed' }],
          }),
        })
        const data = await res.json()
        const accounts = data?.result?.value || []
        allAccounts.push(...accounts)
      } catch (e) {
        console.error(`[Solana] Failed to fetch token accounts for program ${programId}:`, e)
      }
    }

    const balances: TokenBalance[] = []
    for (const acc of allAccounts) {
      const info = acc.account?.data?.[0]?.info || {}
      const mint = info.mint
      const tokenAmount = info.tokenAmount || {}
      const uiAmount = Number(tokenAmount.uiAmountString || tokenAmount.uiAmount || 0)
      if (uiAmount > 0) {
        const tokenInfo = KNOWN_TOKENS[mint]
        balances.push({
          mint,
          symbol: tokenInfo?.symbol || mint.slice(0, 6),
          decimals: tokenAmount.decimals || 0,
          amount: uiAmount,
          uiAmountString: tokenAmount.uiAmountString || '0',
        })
      }
    }

    // Sort: SOL first (native), then USDC, then USDT, then others alphabetically
    balances.sort((a, b) => {
      if (a.symbol === 'SOL') return -1
      if (b.symbol === 'SOL') return 1
      if (a.symbol === 'USDC') return -1
      if (b.symbol === 'USDC') return 1
      if (a.symbol === 'USDT') return -1
      if (b.symbol === 'USDT') return 1
      return a.symbol.localeCompare(b.symbol)
    })
    return balances
  },

  // Get known token logos (from Solana token list / CoinGecko fallback)
  getTokenLogo: (mint: string): TokenLogo | null =>
    KNOWN_TOKENS[mint] || null,

  // Fetch recent transaction signatures for a wallet address
  getSignatures: async (address: string, limit = 5) => {
    if (!address) return []
    return rpcSignatures(address, limit)
  },

  // Fetch and parse the top `limit` on-chain activities for an address.
  // Detects SOL + ANY SPL token send/receive by diffing pre/post balances.
  getRecentActivity: async (address: string, limit = 6): Promise<ActivityItem[]> => {
    if (!address) return []
    // Over-fetch: recent txs often include failures (skipped) and expired
    // entries (null meta), so grab a buffer to still fill `limit` rows.
    const sigs = await solanaApi.getSignatures(address, Math.min(limit * 5, 50))
    const out: ActivityItem[] = []

    for (const s of sigs) {
      if (out.length >= limit) break
      if (s.err) continue
      const dateStr = s.blockTime ? new Date(s.blockTime * 1000).toISOString() : new Date().toISOString()
      try {
        const tx = await rpcTransaction(s.signature)
        if (!tx?.meta) {
          // Tx no longer available on this RPC node — still surface it.
          out.push({ label: 'On-chain transaction', amount: '—', type: 'out', date: dateStr, signature: s.signature })
          continue
        }

        const meta = tx.meta
        const msg = tx.transaction?.message || {}
        const keys: Array<{ pubkey: string }> = msg.accountKeys || []
        // Versioned txs can reference the owner only via address lookup tables.
        const loaded = [
          ...(msg.loadedAddresses?.writable || []),
          ...(msg.loadedAddresses?.readonly || []),
        ].map((pubkey: string) => ({ pubkey }))
        const allKeys = [...keys, ...loaded]
        const idx = allKeys.findIndex(k => k.pubkey === address)

        const preSol = idx >= 0 ? (meta.preBalances?.[idx] ?? 0) : 0
        const postSol = idx >= 0 ? (meta.postBalances?.[idx] ?? 0) : 0
        const solDelta = (postSol - preSol) / 1e9

        const preTok = (meta.preTokenBalances || []).filter((b: any) => b.owner === address)
        const postTok = (meta.postTokenBalances || []).filter((b: any) => b.owner === address)

        // Net token deltas per account (handles opened, closed & modified accounts).
        const deltas = new Map<number, { mint: string; delta: number }>()
        for (const pre of preTok) {
          deltas.set(pre.accountIndex, { mint: pre.mint, delta: -(pre.uiTokenAmount?.uiAmount || 0) })
        }
        for (const post of postTok) {
          const prev = deltas.get(post.accountIndex)
          deltas.set(post.accountIndex, {
            mint: post.mint,
            delta: (prev?.delta || 0) + (post.uiTokenAmount?.uiAmount || 0),
          })
        }

        let best: { symbol: string; delta: number } | null = null
        for (const { mint, delta } of deltas.values()) {
          if (!delta) continue
          if (!best || Math.abs(delta) > Math.abs(best.delta)) {
            const known = KNOWN_TOKENS[mint]
            const symbol = known?.symbol || `${mint.slice(0, 4)}…${mint.slice(-4)}`
            best = { symbol, delta }
          }
        }

        let label: string
        let amount: string
        let type: 'in' | 'out'
        if (best) {
          type = best.delta > 0 ? 'in' : 'out'
          label = `${type === 'in' ? 'Received' : 'Sent'} ${best.symbol}`
          amount = `${Math.abs(best.delta).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${best.symbol}`
        } else if (solDelta !== 0) {
          type = solDelta > 0 ? 'in' : 'out'
          label = `${type === 'in' ? 'Received' : 'Sent'} SOL`
          amount = `${Math.abs(solDelta).toLocaleString(undefined, { maximumFractionDigits: 6 })} SOL`
        } else {
          // Successful tx but no net balance change for this owner — still list it.
          out.push({ label: 'On-chain transaction', amount: '—', type: 'out', date: dateStr, signature: s.signature })
          continue
        }

        out.push({
          label,
          amount,
          type,
          date: dateStr,
          signature: s.signature,
        })
      } catch (e) {
        console.error('[Solana] Failed to parse tx:', e)
      }
    }

    return out
  },

  // Native SOL balance for an address (in SOL).
  getSolBalance: async (owner: string): Promise<number> => {
    if (!owner) return 0
    try {
      const res = await fetch(RPC, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [owner] }),
      })
      const data = await res.json()
      return (data?.result?.value || 0) / 1e9
    } catch (e) {
      console.error('[Solana] Failed to fetch SOL balance:', e)
      return 0
    }
  },

  // All SPL token balances for a wallet (Token + Token-2022 programs).
  getAllTokenBalances: async (owner: string): Promise<TokenBalance[]> => {
    if (!owner) return []
    const PROGRAMS = [
      'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
    ]
    const balances: TokenBalance[] = []
    for (const programId of PROGRAMS) {
      const payload = {
        jsonrpc: '2.0',
        id: 1,
        method: 'getTokenAccountsByOwner',
        params: [owner, { programId }, { encoding: 'jsonParsed' }],
      }
      try {
        const res = await fetch(RPC, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const data = await res.json()
        const accounts = data?.result?.value || []
        for (const acc of accounts) {
          const info = acc.account?.data?.[0]?.info || {}
          const mint = info.mint
          if (!mint) continue
          const amt = info.tokenAmount?.uiAmount || 0
          if (amt <= 0) continue
          const known = KNOWN_TOKENS[mint]
          balances.push({
            mint,
            symbol: known?.symbol || `${mint.slice(0, 4)}…${mint.slice(-4)}`,
            decimals: info.tokenAmount?.decimals || 0,
            amount: amt,
            uiAmountString: info.tokenAmount?.uiAmountString || '0',
          })
        }
      } catch (e) {
        console.error('[Solana] Failed to fetch token balances:', e)
      }
    }
    balances.sort((a, b) => b.amount - a.amount)
    return balances
  },
}

export const coingeckoApi = {
  // Simple price for USDC/USDT in USD
  getPrices: async (): Promise<{ usdc: number; usdt: number }> => {
    try {
      const res = await fetch(
        'https://api.coingecko.com/api/v3/simple/price?ids=usd-coin,tether&vs_currencies=usd&include_24hr_change=true'
      )
      const data = await res.json()
      return {
        usdc: data?.['usd-coin']?.usd ?? 1,
        usdt: data?.tether?.usd ?? 1,
      }
    } catch (e) {
      console.error('[CoinGecko] Failed to fetch prices:', e)
      return { usdc: 1, usdt: 1 }
    }
  },

  // Get token details including logo from CoinGecko
  getToken: async (id: string) => {
    try {
      const res = await fetch(`https://api.coingecko.com/api/v3/coins/${id}`)
      return res.json()
    } catch (e) {
      console.error('[CoinGecko] Failed to fetch token:', e)
      return null
    }
  },

  // Resolve a token logo URL from CoinGecko (image.small), with a CDN fallback.
  getTokenLogo: async (id: string): Promise<string> => {
    const data = await coingeckoApi.getToken(id)
    const url = data?.image?.small || data?.image?.thumb || ''
    return url
  },
}
