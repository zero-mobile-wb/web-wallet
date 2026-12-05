import { createContext, useContext, useState, useCallback, type ReactNode } from 'react'
import { PrivyProvider as RealPrivyProvider, usePrivy as RealUsePrivy } from '@privy-io/react-auth'
import { env } from './env'

export interface PrivyUser {
  id: string
  email?: string
  walletAddress?: string
}

export interface PrivyContextValue {
  ready: boolean
  authenticated: boolean
  user: PrivyUser | null
  login: () => Promise<void>
  logout: () => void
  getUser: () => PrivyUser | null
}

const PrivyContext = createContext<PrivyContextValue | null>(null)

const SOLANA_CHAINS = ['solana']
const BASE_CHAINS = ['base']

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
  const [user, setUser] = useState<PrivyUser | null>(null)

  const login = useCallback(async (onComplete?: () => void) => {
    await realPrivy.login({ loginMethods: ['email'], walletChainType: 'solana-only' })
    setUser(mapPrivyUser(realPrivy.user))
    onComplete?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const logout = useCallback(() => {
    realPrivy.logout()
    setUser(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const getUser = useCallback((): PrivyUser | null => {
    return mapPrivyUser(realPrivy.user)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <PrivyContext.Provider value={{ 
      ready: realPrivy.ready,
      authenticated: realPrivy.authenticated,
      user,
      login,
      logout,
      getUser
    }}>
      {children}
    </PrivyContext.Provider>
  )
}

export function usePrivyAuth() {
  const ctx = useContext(PrivyContext)
  if (!ctx) throw new Error('usePrivyAuth must be used within PrivyProvider')
  return ctx
}

export function mapPrivyUser(realUser: any): PrivyUser | null {
  if (!realUser) return null
  const email = realUser.email?.address || ''

  const isSolana = (w: any) =>
    !!w && (SOLANA_CHAINS.includes(w.chainType) || w.chainType === 'solana')
  const isBase = (w: any) => !!w && (BASE_CHAINS.includes(w.chainType) || w.chainType === 'base')

  // Prefer the directly-attached wallet, then any linked wallet of that chain.
  const linkedWallets: any[] = realUser.linkedAccounts?.filter?.((a: any) => a.type === 'wallet') || []
  const solanaWallet = (isSolana(realUser.wallet) && realUser.wallet.address) ||
    linkedWallets.find(isSolana)?.address || ''
  const baseWallet = (isBase(realUser.wallet) && realUser.wallet.address) ||
    linkedWallets.find(isBase)?.address || ''

  return {
    id: realUser.id,
    email,
    walletAddress: solanaWallet || baseWallet || realUser.wallet?.address || '',
  }
}
