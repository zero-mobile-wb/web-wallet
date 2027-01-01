import { useCallback, useEffect, useRef, useState } from 'react'
import { usePrivy, useCreateWallet } from '@privy-io/react-auth'
import { useCreateWallet as useCreateExtendedWallet } from '@privy-io/react-auth/extended-chains'
import { Copy, RefreshCw } from 'lucide-react'
import { mapPrivyUser, isSolanaAddress, usePrivyChains } from '../lib/privy.tsx'
import { useAuth } from '../contexts/AuthContext'
import { solanaApi } from '../services/solana'
import { env } from '../lib/env'
import StablecoinLogo from '../components/StablecoinLogo'
import baseLogo from '../assets/chains/base.svg'
import stellarLogo from '../assets/chains/stellar.svg'
import arcLogo from '../assets/chains/arc.svg'
import etherLogo from '../assets/tokens/eth.svg'

type ChainId = 'solana' | 'base' | 'polygon' | 'arc' | 'stellar' | 'bitcoin'
type Asset = { chain: ChainId; symbol: string; name: string; amount: number | null; logo?: string }

const NETWORKS: Array<{ id: ChainId; name: string; logo: string; feeToken: string }> = [
  { id: 'solana', name: 'Solana', logo: 'https://blockchains.tatum.io/assets/img/solana.svg', feeToken: 'SOL' },
  { id: 'base', name: 'Base', logo: baseLogo, feeToken: 'ETH' },
  { id: 'polygon', name: 'Polygon', logo: 'https://blockchains.tatum.io/assets/img/polygon.svg', feeToken: 'POL' },
  { id: 'arc', name: 'Arc', logo: arcLogo, feeToken: 'USDC' },
  { id: 'stellar', name: 'Stellar', logo: stellarLogo, feeToken: 'XLM' },
  { id: 'bitcoin', name: 'Bitcoin', logo: 'https://blockchains.tatum.io/assets/img/bitcoin.svg', feeToken: 'BTC' },
]

const RPCS = {
  base: env.baseRpcUrl || 'https://mainnet.base.org',
  polygon: env.polygonRpcUrl,
  arc: env.arcRpcUrl,
}

const EVM_USDC: Record<'base' | 'polygon', string> = {
  base: env.baseUsdcAddress,
  polygon: env.polygonUsdcAddress,
}

const EXPLORERS: Record<'base' | 'polygon', string> = {
  base: 'https://base.blockscout.com/api/v2',
  polygon: 'https://polygon.blockscout.com/api/v2',
}

async function rpc(url: string, method: string, params: unknown[]) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
  })
  if (!response.ok) throw new Error(`RPC request failed (${response.status})`)
  const result = await response.json()
  if (result.error) throw new Error(result.error.message || 'RPC request failed')
  return result.result as string
}

function fromHex(value: string, decimals: number) {
  return Number(BigInt(value || '0x0')) / 10 ** decimals
}

function fromRaw(value: string, decimals: number) {
  if (!value || !/^\d+$/.test(value)) return 0
  return Number(BigInt(value)) / 10 ** Math.min(Math.max(decimals, 0), 36)
}

async function readIndexedEvmAssets(chain: 'base' | 'polygon', address: string): Promise<Asset[]> {
  const [native, tokenResponse] = await Promise.all([
    rpc(RPCS[chain], 'eth_getBalance', [address, 'latest']).catch(() => null),
    fetch(`${EXPLORERS[chain]}/addresses/${encodeURIComponent(address)}/token-balances`).then(async (response) => {
      if (!response.ok) throw new Error(`Token index unavailable (${response.status})`)
      return response.json()
    }).catch(() => null),
  ])

  const result: Asset[] = []
  const nativeAmount = native ? fromHex(native, 18) : 0
  if (nativeAmount > 0) result.push({
    chain,
    symbol: chain === 'base' ? 'ETH' : 'POL',
    name: chain === 'base' ? 'Ether' : 'POL',
    amount: nativeAmount,
    logo: chain === 'base' ? etherLogo : undefined,
  })

  const tokenBalances = Array.isArray(tokenResponse) ? tokenResponse : tokenResponse?.items || []
  for (const item of tokenBalances) {
    const token = item?.token
    const symbol = String(token?.symbol || '').trim()
    const amount = fromRaw(String(item?.value || '0'), Number(token?.decimals ?? 18))
    if (!token?.address_hash || !(amount > 0)) continue
    result.push({
      chain,
      symbol: symbol || `${token.address_hash.slice(0, 6)}…`,
      name: String(token?.name || symbol || 'Token'),
      amount,
      logo: token?.icon_url || undefined,
    })
  }

  // Keep official USDC visible when the explorer index is delayed or unavailable.
  if (!result.some((item) => item.symbol.toUpperCase() === 'USDC')) {
    try {
      const data = `0x70a08231${address.slice(2).toLowerCase().padStart(64, '0')}`
      const raw = await rpc(RPCS[chain], 'eth_call', [{ to: EVM_USDC[chain], data }, 'latest'])
      const amount = fromHex(raw, 6)
      if (amount > 0) result.push({ chain, symbol: 'USDC', name: 'USD Coin', amount })
    } catch { /* unavailable indexed/token balance */ }
  }
  return result
}

async function readArcAsset(address: string): Promise<Asset[]> {
  try {
    const amount = fromHex(await rpc(RPCS.arc, 'eth_getBalance', [address, 'latest']), 18)
    return amount > 0 ? [{ chain: 'arc', symbol: 'USDC', name: 'USD Coin', amount }] : []
  } catch { return [] }
}

function SkeletonRows() {
  return <>{[0, 1, 2, 3].map((id) => <tr key={id} className="animate-pulse border-t border-gray-100"><td className="px-5 py-4"><div className="h-10 w-40 rounded-lg bg-gray-100" /></td><td className="px-5 py-4"><div className="h-5 w-24 rounded-full bg-gray-100" /></td><td className="px-5 py-4"><div className="ml-auto h-4 w-28 rounded bg-gray-100" /></td><td className="px-5 py-4"><div className="h-6 w-6 rounded-full bg-gray-100" /></td></tr>)}</>
}

function AssetIcon({ item, networkLogo }: { item: Asset; networkLogo: string }) {
  if (item.symbol.toUpperCase() === 'USDC' || item.symbol.toUpperCase() === 'USDT') {
    return <StablecoinLogo symbol={item.symbol.toUpperCase() as 'USDC' | 'USDT'} size={38} className="ring-1 ring-black/5" />
  }
  const logo = item.logo || (['SOL', 'POL', 'BTC'].includes(item.symbol.toUpperCase()) ? networkLogo : undefined)
  if (logo) return <img src={logo} alt="" className={`shrink-0 rounded-full bg-white object-contain ring-1 ring-black/5 ${item.symbol.toUpperCase() === 'SOL' ? 'h-8 w-8 p-1' : 'h-[38px] w-[38px]'}`} />
  return <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-600">{item.symbol.slice(0, 2).toUpperCase()}</span>
}

export default function TokensPage() {
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const { account } = useAuth()
  const { getStellarKeypair } = usePrivyChains()
  const { createWallet: createEvmWallet } = useCreateWallet()
  const { createWallet: createExtendedWallet } = useCreateExtendedWallet()
  const address = isSolanaAddress(privyUser?.walletAddress)
    ? privyUser!.walletAddress!
    : isSolanaAddress(account?.walletAddress) ? account!.walletAddress! : ''

  const [assets, setAssets] = useState<Asset[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [evmAddress, setEvmAddress] = useState(privyUser?.baseAddress || '')
  const [bitcoinAddress, setBitcoinAddress] = useState(privyUser?.bitcoinAddress || '')
  const [walletError, setWalletError] = useState('')
  const [addressCreation, setAddressCreation] = useState(false)
  const [copiedAddress, setCopiedAddress] = useState('')
  const attemptedForUser = useRef('')

  useEffect(() => {
    if (!realPrivyUser?.id || attemptedForUser.current === realPrivyUser.id) return
    attemptedForUser.current = realPrivyUser.id
    let cancelled = false
    const createMissingAddresses = async () => {
      const jobs: Promise<void>[] = []
      if (!privyUser?.baseAddress) jobs.push(createEvmWallet().then((wallet: any) => {
        if (!cancelled) setEvmAddress(wallet.address)
      }))
      if (!privyUser?.bitcoinAddress) jobs.push(createExtendedWallet({ chainType: 'bitcoin-segwit' }).then(({ wallet }: any) => {
        if (!cancelled) setBitcoinAddress(wallet.address)
      }))
      if (jobs.length) {
        setAddressCreation(true)
        setWalletError('')
        const results = await Promise.allSettled(jobs)
        if (!cancelled) {
          const failed = results.find((result) => result.status === 'rejected')
          if (failed?.status === 'rejected') setWalletError(failed.reason?.message || 'Could not create every wallet address.')
          setAddressCreation(false)
        }
      }
    }
    void createMissingAddresses()
    return () => { cancelled = true }
  }, [realPrivyUser?.id, privyUser?.baseAddress, privyUser?.bitcoinAddress, createEvmWallet, createExtendedWallet])

  const loadAssets = useCallback(async () => {
    setRefreshing(true)
    const rows: Asset[] = []
    const tasks: Promise<void>[] = []

    if (address) tasks.push((async () => {
      const [sol, tokens] = await Promise.all([
        solanaApi.getSolBalance(address).catch(() => null),
        solanaApi.getAllTokenBalances(address).catch(() => []),
      ])
      if (sol !== null && sol > 0) rows.push({ chain: 'solana', symbol: 'SOL', name: 'Solana', amount: sol })
      for (const token of tokens) {
        const metadata = solanaApi.getTokenLogo(token.mint)
        rows.push({ chain: 'solana', symbol: metadata?.symbol || token.symbol, name: metadata?.name || `${token.mint.slice(0, 6)}…${token.mint.slice(-4)}`, amount: token.amount, logo: metadata?.logoURI })
      }
    })())

    if (evmAddress) for (const chain of ['base', 'polygon'] as const) tasks.push((async () => {
      rows.push(...await readIndexedEvmAssets(chain, evmAddress))
    })())
    if (evmAddress) tasks.push((async () => { rows.push(...await readArcAsset(evmAddress)) })())

    const stellarAddress = getStellarKeypair()?.publicKey() || ''
    if (stellarAddress) tasks.push((async () => {
      try {
        const response = await fetch(`${env.stellarHorizonUrl}/accounts/${stellarAddress}`)
        if (!response.ok) return
        const data = await response.json()
        for (const balance of data.balances || []) {
          const amount = Number(balance.balance)
          if (!(amount > 0)) continue
          if (balance.asset_type === 'native') rows.push({ chain: 'stellar', symbol: 'XLM', name: 'Stellar Lumens', amount })
          if (balance.asset_code === 'USDC' && balance.asset_issuer === 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN') rows.push({ chain: 'stellar', symbol: 'USDC', name: 'USD Coin', amount })
          else if (balance.asset_type !== 'native' && balance.asset_code) rows.push({ chain: 'stellar', symbol: balance.asset_code, name: `${balance.asset_code} asset`, amount })
        }
      } catch { /* inactive Stellar account */ }
    })())

    if (bitcoinAddress) tasks.push((async () => {
      try {
        const response = await fetch(`https://mempool.space/api/address/${encodeURIComponent(bitcoinAddress)}`)
        if (!response.ok) return
        const data = await response.json()
        const confirmed = Number(data.chain_stats?.funded_txo_sum || 0) - Number(data.chain_stats?.spent_txo_sum || 0)
        const pending = Number(data.mempool_stats?.funded_txo_sum || 0) - Number(data.mempool_stats?.spent_txo_sum || 0)
        const amount = (confirmed + pending) / 1e8
        if (amount > 0) rows.push({ chain: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', amount })
      } catch { /* unavailable Bitcoin index */ }
    })())

    await Promise.all(tasks)
    rows.sort((a, b) => NETWORKS.findIndex((network) => network.id === a.chain) - NETWORKS.findIndex((network) => network.id === b.chain) || a.symbol.localeCompare(b.symbol))
    setAssets(rows)
    setLoading(false)
    setRefreshing(false)
  }, [address, evmAddress, bitcoinAddress, getStellarKeypair])

  useEffect(() => { setLoading(true); void loadAssets() }, [loadAssets])

  useEffect(() => {
    if (privyUser?.baseAddress) setEvmAddress(privyUser.baseAddress)
    if (privyUser?.bitcoinAddress) setBitcoinAddress(privyUser.bitcoinAddress)
  }, [privyUser?.baseAddress, privyUser?.bitcoinAddress])

  const visibleAssets = assets.filter((item) => item.amount !== null && item.amount > 0)

  return (
    <main className="w-full px-4 py-6 sm:px-6">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-950">Tokens</h1>
          <p className="mt-1 text-sm text-gray-500">Assets held across your connected networks.</p>
          {addressCreation && <p className="mt-2 text-xs text-gray-500" role="status">Preparing your network addresses…</p>}
          {walletError && <p className="mt-2 text-xs text-amber-700" role="status">{walletError}</p>}
        </div>
        <button type="button" onClick={() => void loadAssets()} disabled={refreshing} className="inline-flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:opacity-60" aria-label="Refresh token balances">
          <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-left" aria-label="Wallet tokens across networks">
          <thead className="bg-gray-50/80 text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-500">
            <tr><th className="px-5 py-3.5">Asset</th><th className="px-5 py-3.5">Network</th><th className="px-5 py-3.5">Wallet address</th><th className="px-5 py-3.5 text-right">Balance</th></tr>
          </thead>
          <tbody>
            {loading ? <SkeletonRows /> : visibleAssets.length ? visibleAssets.map((item, index) => {
              const network = NETWORKS.find((entry) => entry.id === item.chain)!
              const walletAddress = item.chain === 'solana' ? address
                : item.chain === 'base' || item.chain === 'polygon' || item.chain === 'arc' ? evmAddress
                  : item.chain === 'stellar' ? getStellarKeypair()?.publicKey() || '' : bitcoinAddress
              return <tr key={`${item.chain}-${item.symbol}-${index}`} className="border-t border-gray-100 transition-colors hover:bg-gray-50/70">
                <td className="px-5 py-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <AssetIcon item={item} networkLogo={network.logo} />
                    <div className="min-w-0"><p className="truncate text-sm font-medium text-gray-950">{item.name}</p><p className="mt-0.5 text-xs text-gray-500">{item.symbol}</p></div>
                  </div>
                </td>
                <td className="px-5 py-3.5"><div className="flex flex-col items-start gap-1"><span className="inline-flex items-center gap-2 text-sm font-medium text-gray-800"><img src={network.logo} alt="" className="h-5 w-5 rounded-full object-contain" />{network.name}</span><span className="pl-7 text-[11px] text-gray-400">Fees in {network.feeToken}</span></div></td>
                <td className="px-5 py-3.5">
                  {walletAddress ? <button type="button" onClick={() => { void navigator.clipboard.writeText(walletAddress).then(() => { setCopiedAddress(item.chain); window.setTimeout(() => setCopiedAddress((current) => current === item.chain ? '' : current), 1600) }).catch(() => setCopiedAddress('')) }} className="inline-flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left font-mono text-xs text-gray-500 transition hover:bg-gray-100 hover:text-gray-800" title={walletAddress} aria-label={`Copy ${network.name} wallet address`}>
                    <span className="truncate">{walletAddress.slice(0, 7)}…{walletAddress.slice(-5)}</span><Copy size={12} className="shrink-0" />{copiedAddress === item.chain && <span className="font-sans text-[10px] text-green-700">Copied</span>}
                  </button> : <span className="text-xs text-gray-400">Address unavailable</span>}
                </td>
                <td className="px-5 py-3.5 text-right text-sm font-medium tabular-nums text-gray-950">{item.amount!.toLocaleString(undefined, { maximumFractionDigits: 8 })} <span className="text-gray-500">{item.symbol}</span></td>
              </tr>
            }) : <tr><td colSpan={4} className="px-5 py-14 text-center"><p className="text-sm font-medium text-gray-800">No tokens found</p><p className="mt-1 text-xs text-gray-500">Balances will appear here when your connected wallets hold assets.</p></td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  )
}
