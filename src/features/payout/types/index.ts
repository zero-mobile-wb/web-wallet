export interface SPLToken {
  mint: string
  symbol: string
  name: string
  logoURI: string
  decimals: number
  balance: number
  uiAmount: number
}

export interface TokenValidationResult {
  mint: string
  valid: boolean
  routeExists: boolean
  priceImpactPct: number
  usdValue: number
  usdcOutAmount: number
  error?: string
}

export interface SelectedToken extends SPLToken {
  amount: string
  validation?: TokenValidationResult
}

export interface PayoutQuote {
  tokens: Array<{
    mint: string
    symbol: string
    amountIn: number
    usdcOut: number
    swapTx: string
  }>
  totalUsdc: number
  estimatedNgn: number
  flipeetRate: number
  valid: boolean
  errors: string[]
}

export interface PayoutInitiateRequest {
  totalUsdc: number
  recipient: {
    accountNumber: string
    bankCode: string
    bankName: string
    name: string
  }
  reference: string
}

export interface PayoutInitiateResponse {
  depositAddress: string
  reference: string
  expiresAt: string
}

export interface PayoutStatus {
  reference: string
  status: 'pending' | 'swapping' | 'depositing' | 'sent' | 'failed' | 'refunded'
  totalUsdc: number
  estimatedNgn: number
  recipient: {
    accountNumber: string
    bankName: string
  }
  error?: string
  createdAt: string
  updatedAt: string
}

export interface Bank {
  code: string
  name: string
}

export const MIN_TOKEN_VALUE_USD = 0
export const MAX_TOKENS = 7
export const MAX_PRICE_IMPACT_PCT = 3
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'