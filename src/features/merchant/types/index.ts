export interface MerchantProfile {
  businessName: string
  category: MerchantCategory
  categoryOther?: string
  logoUrl?: string
  mapPin?: {
    lat: number
    lng: number
    address: string
  }
  createdAt: string
  isActive: boolean
}

export type MerchantCategory =
  | 'food_drinks'
  | 'groceries'
  | 'fashion'
  | 'beauty_salon'
  | 'transport'
  | 'health'
  | 'electronics'
  | 'services_repairs'
  | 'education'
  | 'other'

export const MERCHANT_CATEGORIES: { value: MerchantCategory; label: string }[] = [
  { value: 'food_drinks', label: 'Food and drinks' },
  { value: 'groceries', label: 'Groceries' },
  { value: 'fashion', label: 'Fashion' },
  { value: 'beauty_salon', label: 'Beauty and salon' },
  { value: 'transport', label: 'Transport' },
  { value: 'health', label: 'Health' },
  { value: 'electronics', label: 'Electronics' },
  { value: 'services_repairs', label: 'Services and repairs' },
  { value: 'education', label: 'Education' },
  { value: 'other', label: 'Other' },
]

export const BLOCKED_BRANDS = [
  'google', 'apple', 'microsoft', 'amazon', 'facebook', 'meta', 'twitter', 'x',
  'instagram', 'whatsapp', 'telegram', 'tiktok', 'youtube', 'netflix', 'spotify',
  'uber', 'airbnb', 'stripe', 'paypal', 'square', 'shopify', 'coinbase', 'binance',
  'nigeria', 'cbn', 'central bank', 'federal', 'government', 'bank', 'guaranty',
  'access', 'zenith', 'first bank', 'gtb', 'uba', 'fidelity', 'stanbic', 'union',
  'wema', 'sterling', 'polaris', 'keystone', 'unity', 'providus', 'kuda', 'opay',
  'palmpay', 'flutterwave', 'paystack', 'moniepoint', 'kora', 'bitnob', 'flipeet',
]

export function isBrandBlocked(name: string): boolean {
  const lower = name.toLowerCase()
  return BLOCKED_BRANDS.some((brand) => lower.includes(brand))
}

export interface Invoice {
  id: string
  reference: string
  amount: number
  asset: 'USDC' | 'NGN'
  network: string
  address: string
  status: 'pending' | 'completed' | 'failed' | 'expired'
  customerEmail?: string
  customerName?: string
  metadata?: Record<string, any>
  createdAt: string
  completedAt?: string
  expiresAt?: string
  usdValue: number
  nairaValue: number
  type?: 'invoice' | 'checkout'
  paymentMethod?: 'usdc' | 'ngn'
  vaAccountNumber?: string
  vaBankName?: string
  recipient?: string
  solanaPayUrl?: string
  solanaPayReference?: string
  paidAt?: string | null
  paidViaSignature?: string | null
}

export interface Checkout {
  id: string
  reference: string
  txRef: string
  amount: number
  amountUsdc?: number
  currency: 'NGN'
  checkoutUrl: string
  status: 'pending' | 'completed' | 'failed' | 'expired'
  customerEmail?: string
  customerName?: string
  memo?: string
  metadata?: Record<string, any>
  createdAt: string
  completedAt?: string
  expiresAt?: string
  usdValue: number
  nairaValue: number
  type?: 'invoice' | 'checkout'
  paymentMethod?: 'usdc' | 'ngn'
  recipient?: string
  address?: string
  network?: string
  solanaPayUrl?: string
  solanaPayReference?: string
  paidAt?: string | null
  paidViaSignature?: string | null
}

export type MerchantTransaction = Invoice | Checkout

export interface MerchantStats {
  totalSales: number
  totalSalesNaira: number
  totalTransactions: number
  pendingTransactions: number
  completedTransactions: number
  failedTransactions: number
  stablecoinBalance: number
  vaBalance: number
  dailySales: { date: string; amount: number; naira: number }[]
}

export interface CreateInvoiceRequest {
  /** Amount the merchant is charging, in NGN. ZeroSpend converts to USDC for USDC invoices. */
  amount: number
  /** 'usdc' = customer pays USDC (crypto deposit). 'ngn' = bank transfer to the merchant's existing naira account. */
  paymentMethod?: 'usdc' | 'ngn'
  customerEmail?: string
  customerName?: string
  metadata?: Record<string, any>
  /** Privy Solana wallet — lets the server backfill accounts that registered with email only. */
  walletAddress?: string
}

export interface CreateCheckoutRequest {
  amount: number
  currency?: 'NGN'
  email?: string
  memo?: string
  reference?: string
  redirectUrl?: string
  metadata?: Record<string, any>
  /** Merchant Solana wallet — receives the USDC via Solana Pay. */
  walletAddress?: string
}