import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react'
import {
  PrivyProvider as RealPrivyProvider,
  usePrivy as RealUsePrivy,
} from '@privy-io/react-auth'
import { env } from './env'
import { Keypair } from '@stellar/stellar-sdk'

export interface PrivyUser {
  id: string
  email?: string
  walletAddress?: string
  baseAddress?: string
  stellarAddress?: string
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
  return (
    <RealPrivyProvider appId={env.privyAppId}>
      <PrivyInner>{children}</PrivyInner>
    </RealPrivyProvider>
  )
}

function PrivyInner({ children }: { children: ReactNode }) {
  const realPrivy = RealUsePrivy()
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
    await realPrivy.login({ loginMethods: ['email'], walletChainType: 'solana-only' })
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

  const signBaseTransaction = useCallback(async (tx: any): Promise<any> => {
    if (!user) throw new Error('Not authenticated')
    const wallets = collectWallets(realPrivy.user, [])
    const wallet = findWallet(wallets, (w: any) => BASE_CHAINS.includes(w.chainType) && w.address === user.baseAddress)
    if (!wallet || !(wallet as any).signTransaction) {
      throw new Error('No signable Base wallet available')
    }
    return (wallet as any).signTransaction(tx)
  }, [user, realPrivy.user])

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

  return {
    id: realUser.id,
    email,
    walletAddress: solanaWallet?.address || '',
    baseAddress: baseWallet?.address || '',
    stellarAddress: '',
  }
}

// Base58 (32–44 chars, no 0/O/I/l) — distinguishes Solana addresses from
// EVM 0x… addresses that may be stale-saved on the ZeroSpend record.
export function isSolanaAddress(addr: unknown): boolean {
  return typeof addr === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)
}
