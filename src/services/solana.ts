import { env } from '../lib/env'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
import { PublicKey } from '@solana/web3.js'

const RPC = env.rpcFastUrl
// Account and balance reads use the wallet's same-origin RPCFast proxy first.
// Signature history and historical transactions are NOT indexed on RPCFast
// (getSignaturesForAddress/getTransaction return empty/null for real wallets),
// so those methods use public mainnet through a separate same-origin proxy.
const HISTORY_RPC = '/solana-history-rpc'
// Use RPCFast through the wallet's same-origin proxy first, then direct. This
// avoids a browser CORS failure from the API server's separate RPC endpoint.
const RPC_ENDPOINTS = [...new Set(['/solana-rpc', RPC].filter(Boolean) as string[])]
const HISTORY_ENDPOINTS = [...new Set([HISTORY_RPC, '/solana-rpc'].filter(Boolean) as string[])]
const TX_OPTS = { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function rpcPost(url: string, method: string, params: any): Promise<any> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 15000)
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: ctrl.signal,
      })
      if (res.status === 429 && attempt === 0) {
        await sleep(500)
        continue
      }
      const data = await res.json().catch(() => null)
      return data?.error ? null : data?.result ?? null
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

// First non-null result across the endpoint chain.
async function rpcFirst(method: string, params: any): Promise<any> {
  for (const url of RPC_ENDPOINTS) {
    const result = await rpcPost(url, method, params)
    if (result != null) return result
  }
  return null
}

// Public mainnet RPC rate-limits aggressively (429), so history requests
// retry with backoff and are batched whenever possible.
async function historyFetchJson(url: string, body: any, timeoutMs = 12000): Promise<any> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      })
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('retry-after'))
        const wait = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 2000)
          : 500 * (attempt + 1)
        await sleep(wait)
        continue
      }
      if (!res.ok) return null
      return await res.json().catch(() => null)
    } catch {
      if (attempt < 2) await sleep(300)
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

// JSON-RPC batch history call (one HTTP request for many getTransaction calls).
async function historyRpcBatch(method: string, paramsList: any[][]): Promise<any[]> {
  if (!paramsList.length) return []
  const body = paramsList.map((params, id) => ({ jsonrpc: '2.0', id, method, params }))
  for (const url of HISTORY_ENDPOINTS) {
    const data = await historyFetchJson(url, body, 20000)
    if (!Array.isArray(data)) continue
    const byId = new Map<number, any>()
    for (const item of data) {
      if (item && typeof item.id === 'number' && !item.error) {
        byId.set(item.id, item.result ?? null)
      }
    }
    return paramsList.map((_, i) => byId.get(i) ?? null)
  }
  return paramsList.map(() => null)
}

// Collect signatures, paginating with `before` and deduping by signature.
async function rpcSignatures(address: string, limit: number): Promise<any[]> {
  const seen = new Map<string, any>()
  for (const url of HISTORY_ENDPOINTS) {
    let before: string | undefined
    let gotAny = false
    for (let page = 0; page < 3; page++) {
      const data = await historyFetchJson(url, {
        jsonrpc: '2.0',
        id: 1,
        method: 'getSignaturesForAddress',
        params: [
          address,
          { limit: 100, commitment: 'confirmed', ...(before ? { before } : {}) },
        ],
      })
      const result = !Array.isArray(data) && data && !data.error ? data.result : null
      if (!Array.isArray(result) || result.length === 0) break
      gotAny = true
      let added = 0
      for (const s of result) {
        if (s?.signature && !seen.has(s.signature)) { seen.set(s.signature, s); added++ }
      }
      before = result[result.length - 1]?.signature
      if (result.length < 100 || !added || !before) break
      if (seen.size >= limit) break
    }
    if (gotAny || seen.size >= limit) break
  }
  return [...seen.values()].slice(0, limit)
}

const txCache = new Map<string, any>()

// getTokenAccountsByOwner (jsonParsed) returns data as an OBJECT
// { program, parsed: { info }, space } — unlike getAccountInfo, whose data
// is an array [parsed, "jsonParsed"]. Reading data[0].info here silently
// dropped EVERY SPL token balance (SOL via getBalance still worked).
function tokenAccountInfo(acc: any): any {
  const data = acc?.account?.data
  return data?.parsed?.info || data?.[0]?.info || {}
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

const TOKEN_PROGRAMS = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbBqPfTXRY523pjjQPfVyt6h2yYJY8C34v', // Token-2022
]

// Union of token balances across ALL endpoints, deduped by mint keeping the
// largest amount seen. getTokenAccountsByOwner is index-based and LB nodes
// disagree — one node can return zero accounts for a wallet holding USDC
// while its direct ATA read is correct (which is why SOL via getBalance
// showed but USDC did not). The ATA reads below are direct account reads
// and cannot be missed by an index, so USDC/USDT are guaranteed from them.
async function fetchTokenBalances(owner: string): Promise<TokenBalance[]> {
  if (!owner) return []
  const byMint = new Map<string, TokenBalance>()
  const consider = (mint: string, amt: number, decimals: number, uiAmountString: string) => {
    if (!mint || !(amt > 0)) return
    const prev = byMint.get(mint)
    if (prev && prev.amount >= amt) return
    const known = KNOWN_TOKENS[mint]
    byMint.set(mint, {
      mint,
      symbol: known?.symbol || mint.slice(0, 6),
      decimals,
      amount: amt,
      uiAmountString: uiAmountString || String(amt),
    })
  }

  const ownerQueries = RPC_ENDPOINTS.flatMap(url =>
    TOKEN_PROGRAMS.map(programId =>
      rpcPost(url, 'getTokenAccountsByOwner', [
        owner,
        { programId },
        { encoding: 'jsonParsed' },
      ]).catch(() => null)
    )
  )
  for (const result of await Promise.all(ownerQueries)) {
    const accounts = result?.value || []
    for (const acc of accounts) {
      const info = tokenAccountInfo(acc)
      if (!info.mint) continue
      const t = info.tokenAmount || {}
      consider(info.mint, Number(t.uiAmountString ?? t.uiAmount ?? 0), t.decimals || 0, t.uiAmountString || '0')
    }
  }

  // Direct ATA reads for USDC/USDT — authoritative even when every node's
  // token-account index missed the account.
  let ownerPk: PublicKey | null = null
  try { ownerPk = new PublicKey(owner) } catch { ownerPk = null }
  if (ownerPk) {
    await Promise.all([USDC_MINT, USDT_MINT].map(async (mint) => {
      try {
        const ata = getAssociatedTokenAddressSync(new PublicKey(mint), ownerPk!).toBase58()
        const res = await rpcFirst('getTokenAccountBalance', [ata])
        const v = res?.value
        if (v) consider(mint, Number(v.uiAmountString ?? v.uiAmount ?? 0), v.decimals || 0, v.uiAmountString || '0')
      } catch { /* ATA may not exist yet */ }
    }))
  }

  return [...byMint.values()]
}

const activityInflight = new Map<string, Promise<ActivityItem[]>>()

async function fetchRecentActivity(address: string, limit: number): Promise<ActivityItem[]> {
  // Over-fetch signatures: recent txs often include failures (skipped),
  // expired entries (null meta) and no-op txs, so scan a deep buffer until
  // `limit` real balance-change rows are found.
  const sigs = await rpcSignatures(address, Math.min(limit * 10, 300))
  const real: ActivityItem[] = []
  const placeholders: ActivityItem[] = []
  const candidates = sigs.filter((s: any) => !s.err)
  const deadline = Date.now() + 12000
  const BATCH_SIZE = 20

  for (let i = 0; i < candidates.length && real.length < limit && Date.now() < deadline; i += BATCH_SIZE) {
    const batch = candidates.slice(i, i + BATCH_SIZE)
    const batchSigs: string[] = batch.map((s: any) => s.signature)
    const uncached = batchSigs.filter((sig) => !txCache.has(sig))
    if (uncached.length) {
      const fetched = await historyRpcBatch(
        'getTransaction',
        uncached.map((sig) => [sig, TX_OPTS]),
      )
      if (txCache.size > 800) txCache.clear()
      uncached.forEach((sig, idx) => {
        const result = fetched[idx]
        if (result?.meta) txCache.set(sig, result)
      })
    }

    for (let j = 0; j < batch.length; j++) {
      const s = batch[j]
      const tx = txCache.get(s.signature) ?? null
      const dateStr = s.blockTime ? new Date(s.blockTime * 1000).toISOString() : new Date().toISOString()
      if (!tx?.meta) {
        placeholders.push({ label: 'On-chain transaction', amount: '—', type: 'out', date: dateStr, signature: s.signature })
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

      if (best) {
        const type = best.delta > 0 ? 'in' : 'out'
        real.push({
          label: `${type === 'in' ? 'Received' : 'Sent'} ${best.symbol}`,
          amount: `${Math.abs(best.delta).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${best.symbol}`,
          type,
          date: dateStr,
          signature: s.signature,
        })
      } else if (solDelta !== 0) {
        const type = solDelta > 0 ? 'in' : 'out'
        real.push({
          label: `${type === 'in' ? 'Received' : 'Sent'} SOL`,
          amount: `${Math.abs(solDelta).toLocaleString(undefined, { maximumFractionDigits: 6 })} SOL`,
          type,
          date: dateStr,
          signature: s.signature,
        })
      } else {
        // Successful tx but no net balance change for this owner.
        placeholders.push({ label: 'On-chain transaction', amount: '—', type: 'out', date: dateStr, signature: s.signature })
      }
    }
  }

  // Real balance-change rows first; unparsable/no-op entries only fill any
  // remaining slots so the list shows up to `limit` rows whenever the
  // wallet has that many transactions.
  return [...real, ...placeholders].slice(0, limit)
}

export const solanaApi = {
  // Read one SPL token balance through the RPC fallback chain. This is used
  // by on/off-ramp tracking, where a single failing RPC must not leave stale UI.
  getTokenBalance: async (owner: string, mint: string): Promise<number | null> => {
    if (!owner || !mint) return null
    try {
      const ownerPk = new PublicKey(owner)
      const mintPk = new PublicKey(mint)
      const ata = getAssociatedTokenAddressSync(mintPk, ownerPk).toBase58()
      const direct = await rpcFirst('getTokenAccountBalance', [ata])
      if (direct?.value) return Number(direct.value.uiAmountString ?? direct.value.uiAmount ?? 0)

      const accounts = await rpcFirst('getTokenAccountsByOwner', [owner, { mint }, { encoding: 'jsonParsed' }])
      if (!accounts || !Array.isArray(accounts.value)) return null
      return accounts.value.reduce((sum: number, account: any) => {
        const info = tokenAccountInfo(account)
        return sum + Number(info?.tokenAmount?.uiAmountString ?? info?.tokenAmount?.uiAmount ?? 0)
      }, 0)
    } catch {
      return null
    }
  },

  // Fetch ALL SPL token balances (Token program + Token-2022), not just USDC/USDT
  getTokenBalances: async (owner: string): Promise<TokenBalance[]> => {
    const balances = await fetchTokenBalances(owner)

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
  getRecentActivity: async (address: string, limit = 10): Promise<ActivityItem[]> => {
    if (!address) return []
    const key = `${address}:${limit}`
    const inflight = activityInflight.get(key)
    if (inflight) return inflight
    const promise = fetchRecentActivity(address, limit).finally(() => {
      if (activityInflight.get(key) === promise) activityInflight.delete(key)
    })
    activityInflight.set(key, promise)
    return promise
  },

  // Native SOL balance for an address (in SOL).
  getSolBalance: async (owner: string): Promise<number> => {
    if (!owner) return 0
    const res = await rpcFirst('getBalance', [owner])
    return (res?.value || 0) / 1e9
  },

  // All SPL token balances for a wallet (Token + Token-2022 programs).
  getAllTokenBalances: async (owner: string): Promise<TokenBalance[]> => {
    const balances = await fetchTokenBalances(owner)
    balances.sort((a, b) => b.amount - a.amount)
    return balances
  },

  // Derive the user's USDC Associated Token Account (ATA) on Solana.
  // Used as the CCTP mintRecipient when USDC is bridged to Solana.
  getAssociatedTokenAddress: (owner: string): string => {
    if (!owner) throw new Error('Owner address required')
    const ownerPk = new PublicKey(owner)
    const usdcMint = new PublicKey(USDC_MINT)
    return getAssociatedTokenAddressSync(usdcMint, ownerPk).toBase58()
  },
}

export const coingeckoApi = {
  // Simple prices for SOL/USDC/USDT in USD
  getPrices: async (): Promise<{ usdc: number; usdt: number; sol: number }> => {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 6000)
    try {
      const res = await fetch(
        'https://api.coingecko.com/api/v3/simple/price?ids=usd-coin,tether,solana&vs_currencies=usd&include_24hr_change=true',
        { signal: ctrl.signal },
      )
      const data = await res.json()
      return {
        usdc: data?.['usd-coin']?.usd ?? 1,
        usdt: data?.tether?.usd ?? 1,
        sol: data?.solana?.usd ?? 0,
      }
    } catch (e) {
      console.error('[CoinGecko] Failed to fetch prices:', e)
      return { usdc: 1, usdt: 1, sol: 0 }
    } finally {
      clearTimeout(timer)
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
