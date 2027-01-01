import { useEffect, useRef, useState } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { useCreateWallet } from '@privy-io/react-auth'
import { useCreateWallet as useCreateExtendedWallet } from '@privy-io/react-auth/extended-chains'
import { mapPrivyUser, isSolanaAddress, usePrivyChains } from '../lib/privy.tsx'
import { useAuth } from '../contexts/AuthContext'
import { solanaApi } from '../services/solana'
import { env } from '../lib/env'
import StablecoinLogo from '../components/StablecoinLogo'
import solanaLogo from '../assets/chains/solana.svg'
import baseLogo from '../assets/chains/base.svg'
import polygonLogo from '../assets/chains/polygon.svg'
import arcLogo from '../assets/chains/arc.svg'
import stellarLogo from '../assets/chains/stellar.svg'
import etherLogo from '../assets/tokens/eth.svg'

type ChainId = 'solana' | 'base' | 'polygon' | 'arc' | 'stellar' | 'bitcoin'
type Asset = { chain: ChainId; symbol: string; name: string; amount: number | null }

const NETWORKS: Array<{ id: ChainId; name: string; ticker: string; gas: string; logo: string; tokens: Array<{ symbol: string; name: string }> }> = [
  { id: 'solana', name: 'Solana', ticker: 'SOL', gas: 'Kora covers network gas; fee is paid in USDC.', logo: solanaLogo, tokens: [{ symbol: 'SOL', name: 'Solana' }, { symbol: 'USDC', name: 'USD Coin' }, { symbol: 'USDT', name: 'Tether USD' }] },
  { id: 'base', name: 'Base', ticker: 'ETH', gas: 'Privy sponsorship can charge USDC or USDT when enabled for this app.', logo: baseLogo, tokens: [{ symbol: 'ETH', name: 'Ether' }, { symbol: 'USDC', name: 'USD Coin' }] },
  { id: 'polygon', name: 'Polygon', ticker: 'POL', gas: 'Privy sponsorship can charge USDC or USDT when enabled for this app.', logo: polygonLogo, tokens: [{ symbol: 'POL', name: 'POL' }, { symbol: 'USDC', name: 'USD Coin' }] },
  { id: 'arc', name: 'Arc', ticker: 'USDC', gas: 'Network fees are paid directly in USDC.', logo: arcLogo, tokens: [{ symbol: 'USDC', name: 'USD Coin' }] },
  { id: 'stellar', name: 'Stellar', ticker: 'XLM', gas: 'Network fees are paid in XLM.', logo: stellarLogo, tokens: [{ symbol: 'XLM', name: 'Stellar Lumens' }, { symbol: 'USDC', name: 'USD Coin' }] },
  { id: 'bitcoin', name: 'Bitcoin', ticker: 'BTC', gas: 'Bitcoin miner fees are paid in BTC.', logo: '', tokens: [{ symbol: 'BTC', name: 'Bitcoin · Native SegWit' }] },
]

const RPCS = {
  base: env.baseRpcUrl || 'https://mainnet.base.org',
  polygon: 'https://polygon-rpc.com',
  arc: 'https://rpc.mainnet.arc.io',
}

const EVM_USDC: Record<'base' | 'polygon' | 'arc', string> = {
  base: env.baseUsdcAddress,
  polygon: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
  arc: '0x3600000000000000000000000000000000000000',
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

async function readEvmAsset(chain: 'base' | 'polygon' | 'arc', address: string) {
  const native = await rpc(RPCS[chain], 'eth_getBalance', [address, 'latest'])
  if (chain === 'arc') return [{ chain, symbol: 'USDC', name: 'USD Coin · native gas asset', amount: fromHex(native, 18) } satisfies Asset]
  const data = `0x70a08231${address.slice(2).toLowerCase().padStart(64, '0')}`
  const [usdc, nativeAmount] = await Promise.all([
    rpc(RPCS[chain], 'eth_call', [{ to: EVM_USDC[chain], data }, 'latest']),
    Promise.resolve(native),
  ])
  return [
    { chain, symbol: chain === 'polygon' ? 'POL' : 'ETH', name: chain === 'polygon' ? 'Polygon' : 'Ether', amount: fromHex(nativeAmount, 18) } satisfies Asset,
    { chain, symbol: 'USDC', name: 'USD Coin', amount: fromHex(usdc, 6) } satisfies Asset,
  ]
}

function SkeletonRows() {
  return <>{[0, 1, 2, 3, 4, 5].map((id) => <tr key={id} className="animate-pulse border-t border-gray-100"><td className="px-4 py-4"><div className="h-9 w-36 rounded bg-gray-100" /></td><td className="px-4 py-4"><div className="h-3 w-20 rounded bg-gray-100" /></td><td className="px-4 py-4"><div className="ml-auto h-3 w-24 rounded bg-gray-100" /></td><td className="px-4 py-4"><div className="h-3 w-28 rounded bg-gray-100" /></td><td className="px-4 py-4"><div className="h-3 w-16 rounded bg-gray-100" /></td></tr>)}</>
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
  const [evmAddress, setEvmAddress] = useState(privyUser?.baseAddress || '')
  const [bitcoinAddress, setBitcoinAddress] = useState(privyUser?.bitcoinAddress || '')
  const [walletError, setWalletError] = useState('')
  const [addressCreation, setAddressCreation] = useState(false)
  const attemptedForUser = useRef('')

  useEffect(() => {
    if (!realPrivyUser?.id || attemptedForUser.current === realPrivyUser.id) return
    attemptedForUser.current = realPrivyUser.id
    let cancelled = false
    const createMissingAddresses = async () => {
      const jobs: Promise<void>[] = []
      if (!privyUser?.baseAddress) {
        jobs.push(createEvmWallet().then((wallet: any) => {
          if (!cancelled) setEvmAddress(wallet.address)
        }))
      }
      if (!privyUser?.bitcoinAddress) {
        jobs.push(createExtendedWallet({ chainType: 'bitcoin-segwit' }).then(({ wallet }: any) => {
          if (!cancelled) setBitcoinAddress(wallet.address)
        }))
      }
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

  useEffect(() => {
    let mounted = true
    setLoading(true)
    const load = async () => {
      const rows: Asset[] = []
      const tasks: Promise<void>[] = []

      if (address) tasks.push((async () => {
        const [sol, all] = await Promise.all([
          solanaApi.getSolBalance(address).catch(() => null),
          solanaApi.getAllTokenBalances(address).catch(() => null),
        ])
        if (sol !== null) rows.push({ chain: 'solana', symbol: 'SOL', name: 'Solana', amount: sol })
        if (all) for (const token of all) rows.push({
          chain: 'solana', symbol: token.symbol, name: solanaApi.getTokenLogo(token.mint)?.name || token.symbol,
          amount: token.amount,
        })
      })())

      if (evmAddress) for (const chain of ['base', 'polygon', 'arc'] as const) tasks.push((async () => {
        try { rows.push(...await readEvmAsset(chain, evmAddress)) } catch { /* keep this chain visible with unavailable balances below */ }
      })())

      const stellarAddress = getStellarKeypair()?.publicKey() || ''
      if (stellarAddress) tasks.push((async () => {
        try {
          const response = await fetch(`${env.stellarHorizonUrl}/accounts/${stellarAddress}`)
          if (!response.ok) throw new Error('Stellar account is not activated')
          const data = await response.json()
          for (const balance of data.balances || []) {
            if (balance.asset_type === 'native') rows.push({ chain: 'stellar', symbol: 'XLM', name: 'Stellar Lumens', amount: Number(balance.balance) })
            if (balance.asset_code === 'USDC' && balance.asset_issuer === 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN') {
              rows.push({ chain: 'stellar', symbol: 'USDC', name: 'USD Coin', amount: Number(balance.balance) })
            }
          }
        } catch { /* an inactive account has no balances yet */ }
      })())

      if (bitcoinAddress) tasks.push((async () => {
        try {
          const response = await fetch(`https://mempool.space/api/address/${encodeURIComponent(bitcoinAddress)}`)
          if (!response.ok) throw new Error('Bitcoin balance unavailable')
          const data = await response.json()
          const confirmed = Number(data.chain_stats?.funded_txo_sum || 0) - Number(data.chain_stats?.spent_txo_sum || 0)
          const pending = Number(data.mempool_stats?.funded_txo_sum || 0) - Number(data.mempool_stats?.spent_txo_sum || 0)
          rows.push({ chain: 'bitcoin', symbol: 'BTC', name: 'Bitcoin · Native SegWit', amount: (confirmed + pending) / 1e8 })
        } catch { rows.push({ chain: 'bitcoin', symbol: 'BTC', name: 'Bitcoin · Native SegWit', amount: null }) }
      })())

      await Promise.all(tasks)
      if (!mounted) return
      setAssets(rows)
      setLoading(false)
    }
    void load()
    return () => { mounted = false }
  }, [address, evmAddress, bitcoinAddress, getStellarKeypair])

  useEffect(() => {
    if (privyUser?.baseAddress) setEvmAddress(privyUser.baseAddress)
    if (privyUser?.bitcoinAddress) setBitcoinAddress(privyUser.bitcoinAddress)
  }, [privyUser?.baseAddress, privyUser?.bitcoinAddress])

  return (
    <main className="w-full px-4 py-6 sm:px-6">
      <div className="mb-6">
        <h1 className="mb-1 text-2xl font-bold text-black">Tokens</h1>
        <p className="text-sm text-gray-500">Balances across the networks available in your wallet.</p>
        {addressCreation && <p className="mt-2 text-xs text-gray-500" role="status">Privy is creating your EVM and native SegWit Bitcoin wallet addresses…</p>}
        {walletError && <p className="mt-2 text-xs text-amber-700" role="status">{walletError} Open this page again to retry address creation.</p>}
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[760px] text-left" aria-label="Wallet tokens across networks">
          <thead className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
            <tr><th className="px-4 py-3">Token</th><th className="px-4 py-3">Network</th><th className="px-4 py-3 text-right">Balance</th><th className="px-4 py-3">Wallet address</th><th className="px-4 py-3">Network fees</th></tr>
          </thead>
          <tbody>
            {loading ? <SkeletonRows /> : NETWORKS.flatMap((network) => {
              const walletAddress = network.id === 'solana' ? address
                : network.id === 'base' || network.id === 'polygon' || network.id === 'arc' ? evmAddress
                  : network.id === 'stellar' ? getStellarKeypair()?.publicKey() || '' : bitcoinAddress
              const chainAssets = assets.filter((item) => item.chain === network.id)
              const listedAssets = network.tokens.map((supported) => chainAssets.find((item) => item.symbol === supported.symbol) || {
                chain: network.id, symbol: supported.symbol, name: supported.name, amount: 0,
              })
              return listedAssets.map((item, index) => <tr key={`${network.id}-${item.symbol}-${index}`} className="border-t border-gray-100 align-middle">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    {item.symbol === 'USDC' || item.symbol === 'USDT'
                      ? <StablecoinLogo symbol={item.symbol} size={36} className="ring-1 ring-black/5" />
                      : item.symbol === 'BTC'
                        ? <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F7931A] text-xl font-bold text-white">₿</span>
                        : item.symbol === 'ETH'
                          ? <img src={etherLogo} alt="" className="h-9 w-9 shrink-0 rounded-full object-contain ring-1 ring-black/5" />
                        : network.logo
                          ? <img src={network.logo} alt="" className="h-9 w-9 shrink-0 rounded-full object-contain ring-1 ring-black/5" />
                          : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-bold text-gray-600">{item.symbol.slice(0, 3)}</span>}
                    <div><p className="text-sm font-medium text-gray-950">{item.name}</p><p className="text-[10px] uppercase tracking-wider text-gray-400">{item.symbol}</p></div>
                  </div>
                </td>
                <td className="px-4 py-3 text-sm text-gray-700"><span className="inline-flex items-center gap-2">{network.logo ? <img src={network.logo} alt="" className="h-5 w-5 rounded-full object-contain" /> : <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#F7931A] text-xs font-bold leading-none text-white">₿</span>}{network.name}</span></td>
                <td className="px-4 py-3 text-right text-sm font-medium tabular-nums text-gray-950">{item.amount === null ? 'Unavailable' : `${item.amount.toLocaleString(undefined, { maximumFractionDigits: 6 })} ${item.symbol}`}</td>
                <td className="px-4 py-3 text-xs text-gray-500">{walletAddress ? `${walletAddress.slice(0, 8)}…${walletAddress.slice(-6)}` : addressCreation ? 'Creating address…' : 'Unavailable'}</td>
                <td className="px-4 py-3 text-xs text-gray-500">{network.gas}</td>
              </tr>)
            })}
          </tbody>
        </table>
      </div>
    </main>
  )
}
