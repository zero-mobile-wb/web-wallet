import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { env } from '../lib/env'
import { mapPrivyUser } from '../lib/privy.tsx'
import { zerospendApi } from '../services/zerospend'

const ZS = env.zerospendUrl.replace(/\/$/, '')

export interface ZerospendAccount {
  email: string
  name?: string
  country?: string
  walletAddress?: string
  referralCode?: string | null
  referredBy?: string | null
  referralCount?: number
  balanceNGN: number
  verified: boolean
  virtualAccount: {
    account_number: string
    bank_name: string
    bank_code: string
  } | null
  bitnobVirtualAccount?: {
    account_number: string
    bank_name: string
    bank_code: string
    bitnobAccountId: string
    created_at?: string
  } | null
  bitnobCustomerId?: string
  virtualCards: any[]
  recipients: any[]
  twoFactor: {
    pinSet: boolean
    passkeySet: boolean
    preferred: string
  }
  notifications: any[]
  createdAt: string
  token: string
  needsBitnobMigration: boolean
  // Merchant fields
  isMerchant: boolean
  merchantProfile?: {
    businessName: string
    category: string
    categoryOther?: string
    logoUrl?: string
    mapPin?: { lat: number; lng: number; address: string }
    createdAt: string
    isActive: boolean
  } | null
}

export interface AuthContextValue {
  account: ZerospendAccount | null
  token: string | null
  isAuthenticated: boolean
  isLoading: boolean
  setup: (email: string) => Promise<void>
  checkOtp: (email: string, otp: string) => Promise<boolean>
  verifyOtp: (email: string, otp: string, password: string, referralCode?: string) => Promise<void>
  login: (email: string, password: string) => Promise<void>
  forgotPasswordSendOtp: (email: string) => Promise<void>
  forgotPasswordCheckOtp: (email: string, otp: string) => Promise<void>
  forgotPasswordReset: (email: string, otp: string, newPassword: string) => Promise<void>
  fetchProfile: (token: string) => Promise<ZerospendAccount | null>
  refetchProfile: () => Promise<ZerospendAccount | null>
  needsBitnobMigration: boolean
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const { user: realPrivyUser } = usePrivy()
  const privyWalletAddress = realPrivyUser ? mapPrivyUser(realPrivyUser)?.walletAddress : undefined
  const [account, setAccount] = useState<ZerospendAccount | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // Restore session from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem('zerospend_account')
    if (stored) {
      try {
        setAccount(JSON.parse(stored))
      } catch {}
    }
    setIsLoading(false)
  }, [])

  const persist = useCallback((acct: ZerospendAccount | null) => {
    setAccount(acct)
    if (acct) {
      localStorage.setItem('zerospend_account', JSON.stringify(acct))
    } else {
      localStorage.removeItem('zerospend_account')
    }
  }, [])

  const computeNeedsMigration = useCallback((user: any): boolean => {
    // Needs migration if they have a Flutterwave VA but no Bitnob VA yet
    const hasFlutterwaveVA = user?.virtualAccount?.account_number
    const hasBitnobVA = user?.bitnobVirtualAccount?.account_number
    return Boolean(hasFlutterwaveVA && !hasBitnobVA)
  }, [])

  const setup = useCallback(async (email: string) => {
    const res = await fetch(`${ZS}/api/zerospend/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Link the Privy (Solana) wallet so the server record has it from day one.
      body: JSON.stringify({ email, walletAddress: privyWalletAddress || undefined }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err?.error || 'Registration failed')
    }
  }, [privyWalletAddress])

  const checkOtp = useCallback(async (email: string, otp: string): Promise<boolean> => {
    const res = await fetch(`${ZS}/api/zerospend/auth/check-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp }),
    })
    if (!res.ok) return false
    const data = await res.json().catch(() => ({}))
    return Boolean(data.success)
  }, [])

  const verifyOtp = useCallback(async (email: string, otp: string, password: string, referralCode?: string) => {
    const res = await fetch(`${ZS}/api/zerospend/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp, password, referralCode }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err?.error || 'Verification failed')
    }
    const data = await res.json()
    const token = data.token
    const user = data.user
    persist({ ...user, token, needsBitnobMigration: computeNeedsMigration(user), isMerchant: user.isMerchant ?? false, merchantProfile: user.merchantProfile ?? null })
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const res = await fetch(`${ZS}/api/zerospend/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      if (err.needsOtp) {
        const errWithOtp = new Error('Account requires OTP verification')
        ;(errWithOtp as any).needsOtp = true
        throw errWithOtp
      }
      throw new Error(err?.error || 'Login failed')
    }
    const data = await res.json()
    const token = data.token
    const user = data.user
    persist({ ...user, token, needsBitnobMigration: computeNeedsMigration(user), isMerchant: user.isMerchant ?? false, merchantProfile: user.merchantProfile ?? null })
  }, [])

  const fetchProfile = useCallback(async (token: string): Promise<ZerospendAccount | null> => {
    try {
      const user = await zerospendApi.me(token)
      persist({ ...user, token, needsBitnobMigration: computeNeedsMigration(user), isMerchant: user.isMerchant ?? false, merchantProfile: user.merchantProfile ?? null })
      return { ...user, token, needsBitnobMigration: computeNeedsMigration(user), isMerchant: user.isMerchant ?? false, merchantProfile: user.merchantProfile ?? null }
    } catch (e: any) {
      console.error('[Auth] fetchProfile failed:', e?.message)
      return null
    }
  }, [])

  const refetchProfile = useCallback(async (): Promise<ZerospendAccount | null> => {
    if (!account?.token) return null
    return fetchProfile(account.token)
  }, [account?.token, fetchProfile])

  const forgotPasswordSendOtp = useCallback(async (email: string) => {
    await zerospendApi.forgotPasswordSendOtp(email)
  }, [])

  const forgotPasswordCheckOtp = useCallback(async (email: string, otp: string) => {
    await zerospendApi.forgotPasswordCheckOtp(email, otp)
  }, [])

  const forgotPasswordReset = useCallback(async (email: string, otp: string, newPassword: string) => {
    await zerospendApi.forgotPasswordReset(email, otp, newPassword)
  }, [])

  const logout = useCallback(() => {
    persist(null)
  }, [persist])

  return (
    <AuthContext.Provider value={{
      account,
      token: account?.token || null,
      isAuthenticated: !!account,
      isLoading,
      needsBitnobMigration: account?.needsBitnobMigration ?? false,
      refetchProfile,
      setup,
      checkOtp,
      verifyOtp,
      login,
      forgotPasswordSendOtp,
      forgotPasswordCheckOtp,
      forgotPasswordReset,
      fetchProfile,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
