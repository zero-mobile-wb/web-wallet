import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from 'react'
import {
  PrivyProvider as RealPrivyProvider,
  usePrivy as RealUsePrivy,
  useSendTransaction as RealUseSendTransaction,
} from '@privy-io/react-auth'
// Solana connected wallets (with signTransaction) live in the /solana entrypoint;
// user.linkedAccounts entries are plain JSON with no signing methods.
import {
  useWallets as useSolanaWallets,
  useStandardWallets as useSolanaStandardWallets,
} from '@privy-io/react-auth/solana'
import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit'
import { env } from './env'
import { Keypair } from '@stellar/stellar-sdk'
import { Transaction } from '@solana/web3.js'

export interface PrivyUser {
  id: string
  email?: string
  walletAddress?: string
  baseAddress?: string
  stellarAddress?: string
  bitcoinAddress?: string
}

export interface PrivyContextValue {
  ready: boolean
  authenticated: boolean
  user: PrivyUser | null
  login: () => Promise<void>
  logout: () => void
  getUser: () => PrivyUser | null
  getBaseWallet: () => { address: string } | null
  getStellarKeypair: () => Keypair | null
  signBaseTransaction: (tx: any) => Promise<any>
  signSolanaTransaction: (tx: any) => Promise<any>
  signStellarTransaction: (tx: any) => Promise<any>
}

const PrivyContext = createContext<PrivyContextValue | null>(null)

const SOLANA_CHAINS = ['solana']
const BASE_CHAINS = ['base', 'evm', 'ethereum']

// Simple deterministic seed derivation from Privy user ID (32 bytes).
// Same user ID always produces the same Stellar keypair.
function deriveStellarSeed(userId: string): Uint8Array {
  const buf = new Uint8Array(32)
  for (let i = 0; i < userId.length; i++) {
    buf[i % 32] ^= userId.charCodeAt(i)
  }
  return buf
}

// Collect wallets from every possible Privy source.
function collectWallets(realUser: any, walletsArr: any): any[] {
  const allWallets: any[] = []
  if (realUser?.wallet) allWallets.push(realUser.wallet)
  if (realUser?.linkedAccounts) {
    allWallets.push(...realUser.linkedAccounts.filter((a: any) => a.type === 'wallet'))
  }
  const arr: any = walletsArr
  if (Array.isArray(arr)) allWallets.push(...arr)
  else if (arr?.wallets) allWallets.push(...arr.wallets)
  else if (arr) allWallets.push(arr)
  return allWallets
}

function findWallet(wallets: any[], predicate: (w: any) => boolean): any | null {
  return wallets.find(predicate) || null
}

export function PrivyProvider({ children }: { children: ReactNode }) {
  if (!env.privyAppId) {
    throw new Error('VITE_PRIVY_APP_ID is not set')
  }
  // Privy's Solana sign screens resolve the RPC for the requested chain from
  // config.solana.rpcs (falling back to a default-RPCs plugin we don't
  // register). Without an entry they throw "No RPC configuration found for
  // chain solana:mainnet" while rendering the confirmation modal — white
  // screen mid-signing. Point them at the same RPCFast endpoint the app
  // itself uses (wss:// variant for subscriptions).
  const solanaRpcUrl = env.rpcFastUrl || 'https://api.mainnet-beta.solana.com'
  const solanaWsUrl = solanaRpcUrl.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')
  return (
    <RealPrivyProvider
      appId={env.privyAppId}
      config={{
        // Without this, Privy only creates a Solana embedded wallet if the
        // dashboard has it enabled — users who never got one can never sign.
        embeddedWallets: {
          ethereum: { createOnLogin: 'users-without-wallets' },
          solana: { createOnLogin: 'users-without-wallets' },
        },
        solana: {
          rpcs: {
            'solana:mainnet': {
              rpc: createSolanaRpc(solanaRpcUrl),
              rpcSubscriptions: createSolanaRpcSubscriptions(solanaWsUrl),
              blockExplorerUrl: 'https://explorer.solana.com',
            },
          },
        },
      }}
    >
      <PrivyInner>{children}</PrivyInner>
    </RealPrivyProvider>
  )
}

function PrivyInner({ children }: { children: ReactNode }) {
  const realPrivy = RealUsePrivy()
  const { wallets: solanaWallets } = useSolanaWallets()
  const { wallets: solanaStandardWallets } = useSolanaStandardWallets()
  // Latest wallet lists for polling inside signSolanaTransaction — Privy's
  // connector accounts can populate seconds after login/navigation, and its
  // `ready` flag can stay false in warm sessions (e.g. when an EVM wallet
  // exists but Solana standard accounts haven't emitted yet), which used to
  // fail signing instantly with "wallet is not ready".
  const solanaWalletsRef = useRef(solanaWallets)
  useEffect(() => { solanaWalletsRef.current = solanaWallets }, [solanaWallets])
  const solanaStandardWalletsRef = useRef(solanaStandardWallets)
  useEffect(() => { solanaStandardWalletsRef.current = solanaStandardWallets }, [solanaStandardWallets])
  const { sendTransaction } = RealUseSendTransaction()
  const [user, setUser] = useState<PrivyUser | null>(() =>
    realPrivy.user ? mapPrivyUser(realPrivy.user) : null
  )

  // Keep user in sync when Privy restores a session or login completes
  useEffect(() => {
    const u = realPrivy.user ? mapPrivyUser(realPrivy.user) : null
    setUser(u)
  }, [realPrivy.user])

  const refreshUser = useCallback(() => {
    const u = realPrivy.user ? mapPrivyUser(realPrivy.user) : null
    setUser(u)
    return u
  }, [realPrivy.user])

  const login = useCallback(async (onComplete?: () => void) => {
    await realPrivy.login({ loginMethods: ['email'], walletChainType: 'ethereum-and-solana' })
    const u = refreshUser()
    setUser(u)
    onComplete?.()
  }, [realPrivy, refreshUser])

  const logout = useCallback(() => {
    realPrivy.logout()
    setUser(null)
  }, [realPrivy])

  const getUser = useCallback((): PrivyUser | null => {
    return user
  }, [user])

  const getBaseWallet = useCallback((): { address: string } | null => {
    if (!user) return null
    if (!user.baseAddress) return null
    return { address: user.baseAddress }
  }, [user])

  const getStellarKeypair = useCallback((): Keypair | null => {
    if (!user?.id) return null
    return Keypair.fromRawEd25519Seed(deriveStellarSeed(user.id))
  }, [user?.id])

  // Plain linkedAccounts JSON has no signTransaction method (and the main
  // useWallets() is Ethereum-only in v3) — sign via Privy's embedded-wallet
  // send flow instead. Defaults to Base mainnet (8453) for CCTP bridging.
  const signBaseTransaction = useCallback(async (tx: any): Promise<any> => {
    if (!user) throw new Error('Not authenticated')
    return sendTransaction({
      to: tx?.to,
      data: tx?.data,
      value: tx?.value,
      chainId: tx?.chainId ?? 8453,
      ...(tx?.sponsor === true ? { sponsor: true } : {}),
      ...(user.baseAddress ? { address: user.baseAddress } : {}),
    })
  }, [user, sendTransaction])

  const signSolanaTransaction = useCallback(async (tx: any): Promise<any> => {
    if (!user) throw new Error('Not authenticated')
    // ConnectedStandardSolanaWallet objects from the /solana entrypoint are
    // the only Privy Solana wallets that can actually sign; the same wallet
    // in user.linkedAccounts is plain JSON ({address, chainType, ...}).
    const expected = user.walletAddress
    const serialized: Uint8Array =
      tx instanceof Uint8Array
        ? tx
        : tx.serialize({ requireAllSignatures: false, verifySignatures: false })

    const pickWallet = (list: any[]) =>
      list.find((w: any) => w.address === expected) ||
      list.find((w: any) => isSolanaAddress(w.address)) ||
      list[0] ||
      null

    // Connector accounts often populate a few seconds after login/session
    // restore — wait for the wallet instead of failing on the first render.
    let wallet = pickWallet(solanaWalletsRef.current as any[])
    const deadline = Date.now() + 12000
    while (!wallet && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 250))
      wallet = pickWallet(solanaWalletsRef.current as any[])
    }

    if (!wallet) {
      // Fallback: explicitly connect the embedded standard wallet (this is
      // the embedded-wallet connecting flow the SDK skips in some sessions)
      // and sign through its standard-wallet feature.
      const std: any =
        (solanaStandardWalletsRef.current as any[]).find((w: any) =>
          w.accounts?.some((a: any) => a.address === expected)
        ) ||
        (solanaStandardWalletsRef.current as any[]).find((w: any) => w.accounts?.length) ||
        (solanaStandardWalletsRef.current as any[])[0]
      if (std) {
        try {
          await std.features?.['standard:connect']?.connect()
        } catch { /* already connected / user dismissed */ }
        const account =
          std.accounts?.find((a: any) => a.address === expected) || std.accounts?.[0]
        const signFeature = std.features?.['solana:signTransaction']?.signTransaction
        if (account && signFeature) {
          if (expected && account.address !== expected) {
            console.warn(`[privy] Signing with ${account.address}, expected ${expected}`)
          }
          const { signedTransaction } = await signFeature({ transaction: serialized, account })
          return Transaction.from(signedTransaction)
        }
      }
      throw new Error(
        'Privy Solana wallet is not connected yet. Wait a few seconds and retry — ' +
        'if it persists, log out and back in so Privy connects your embedded Solana wallet.'
      )
    }

    if (expected && wallet.address !== expected) {
      console.warn(`[privy] Signing with ${wallet.address}, expected ${expected}`)
    }
    const { signedTransaction } = await wallet.signTransaction({
      transaction: serialized,
      chain: 'solana:mainnet',
    })
    // Callers expect a Transaction (they call .serialize()) — normalize the
    // raw signed bytes back so the existing offramp/send flows keep working.
    return Transaction.from(signedTransaction)
  }, [user])

  const signStellarTransaction = useCallback(async (tx: any): Promise<any> => {
    const kp = getStellarKeypair()
    if (!kp) throw new Error('No Stellar keypair')
    tx.sign(kp)
    return tx
  }, [getStellarKeypair])

  return (
    <PrivyContext.Provider value={{
      ready: realPrivy.ready,
      authenticated: realPrivy.authenticated,
      user,
      login,
      logout,
      getUser,
      getBaseWallet,
      getStellarKeypair,
      signBaseTransaction,
      signSolanaTransaction,
      signStellarTransaction,
    }}>
      {children}
    </PrivyContext.Provider>
  )
}

export function usePrivyChains() {
  const ctx = useContext(PrivyContext)
  if (!ctx) throw new Error('usePrivyChains must be used within PrivyProvider')
  return ctx
}

// Re-export the real Privy auth hook for components that need it directly.
export function usePrivyAuth() {
  return RealUsePrivy()
}

export function mapPrivyUser(realUser: any): PrivyUser | null {
  if (!realUser) return null
  const email = realUser.email?.address || ''

  const isSolana = (w: any) =>
    !!w && (SOLANA_CHAINS.includes(w.chainType) || w.chainType === 'solana')
  const isBase = (w: any) => !!w && (BASE_CHAINS.includes(w.chainType) || w.chainType === 'base')

  const allWallets = collectWallets(realUser, [])

  // Prefer the embedded (Privy-managed) Solana wallet over any linked external
  // Solana wallet, and NEVER fall back to the primary/EVM wallet address:
  // querying Solana RPC with a 0x… address silently returns zero balances.
  const solanaWallets = allWallets.filter((w: any) => isSolana(w) && isSolanaAddress(w.address))
  const solanaWallet =
    solanaWallets.find((w: any) => w.walletClientType === 'privy') || solanaWallets[0] || null
  const baseWallet = findWallet(allWallets, isBase)
  const bitcoinWallet = findWallet(allWallets, (w: any) =>
    w?.chainType === 'bitcoin-segwit' || w?.chainType === 'bitcoin-taproot'
  )

  return {
    id: realUser.id,
    email,
    walletAddress: solanaWallet?.address || '',
    baseAddress: baseWallet?.address || '',
    stellarAddress: '',
    bitcoinAddress: bitcoinWallet?.address || '',
  }
}

// Base58 (32–44 chars, no 0/O/I/l) — distinguishes Solana addresses from
// EVM 0x… addresses that may be stale-saved on the ZeroSpend record.
export function isSolanaAddress(addr: unknown): boolean {
  return typeof addr === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)
}
