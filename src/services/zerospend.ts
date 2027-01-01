import { env } from '../lib/env'

const ZS = env.zerospendUrl.replace(/\/$/, '')

interface ZSUser {
  email: string
  name?: string
  country?: string
  walletAddress?: string
  balanceNGN: number
  verified: boolean
  virtualAccount: {
    account_number: string
    bank_name: string
    bank_code: string
  } | null
  virtualCards: Array<{
    id: string
    maskedpan: string
    name_on_card: string
    card_type: string
    currency: string
    amount: number
    expiration: string
    is_active: boolean
    frozen: boolean
  }>
  recipients: Array<{
    id: string
    name: string
    account_number: string
    bank_code: string
    bank_name: string
    country: string
    currency: string
  }>
  twoFactor: {
    pinSet: boolean
    passkeySet: boolean
    preferred: string
  }
  notifications: Array<{
    id: string
    kind: string
    title: string
    body: string
    ref: string
    read: boolean
    createdAt: string
  }>
  createdAt: string
  isMerchant: boolean
  merchantProfile: {
    businessName: string
    category: string
    categoryOther?: string
    logoUrl?: string
    mapPin?: { lat: number; lng: number; address: string }
    createdAt: string
    isActive: boolean
  } | null
}

interface ZSTransaction {
  reference: string
  kind: 'onramp' | 'offramp' | 'send' | 'card' | 'va' | 'fundraiser-payout'
  direction: 'in' | 'out'
  asset: string | null
  amount: number | null
  currency: string | null
  status: string
  rawStatus?: string | null
  effectiveStatus: string
  expiresAt: string | null
  createdAt: string
  details: Record<string, any>
}

interface ZSOrderStatus {
  success: boolean
  status: string
  rawStatus?: string | null
  kind: string
  amount: number
  currency: string
  usdcAmount?: number | null
  feeUsdc?: number
  totalUsdc?: number | null
  treasuryStatus?: string | null
  treasury?: {
    address: string
    amount: number
    asset?: string
    chain?: string
    status?: string
  } | null
}

function headers(token?: string) {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) h.Authorization = `Bearer ${token}`
  return h
}

async function json<T>(res: Response): Promise<T> {
  let body: any = {}
  try {
    body = await res.json()
  } catch {}
  if (!res.ok) {
    // Prefer the specific message over the generic error label: backend 500s
    // are {error:'Backend Error', message:<real cause>} and Flipeet failures
    // nest their reason under details.data.message. Previously
    // body.error won, so every failure rendered as just "Backend Error".
    const msg =
      body?.details?.data?.message ||
      body?.details?.message ||
      body?.message ||
      body?.error ||
      `Request failed (${res.status})`
    const err = new Error(msg) as Error & { status?: number; body?: any }
    err.status = res.status
    err.body = body
    throw err
  }
  return body
}

async function get<T>(path: string, token?: string): Promise<T> {
  const res = await fetch(`${ZS}${path}`, { headers: headers(token) })
  return json<T>(res)
}

async function post<T>(path: string, body: any, token?: string, extraHeaders?: Record<string, string>): Promise<T> {
  const res = await fetch(`${ZS}${path}`, {
    method: 'POST',
    headers: { ...headers(token), ...extraHeaders },
    body: JSON.stringify(body),
  })
  return json<T>(res)
}

export const zerospendApi = {
  // GET /api/zerospend/auth/me — current user profile
  me: (token: string) =>
    get<{ success: true; user: ZSUser }>('/api/zerospend/auth/me', token).then(r => r.user),

  // GET /api/zerospend/transactions — current user's transactions
  transactions: (token: string, limit = 50) =>
    get<{ success: true; transactions: ZSTransaction[] }>(
      `/api/zerospend/transactions?limit=${limit}`,
      token
    ).then(r => r.transactions),

  // GET /api/zerospend/auth/va-balance — this VA's balance (sum of completed txns)
  vaBalance: (token: string) =>
    get<{ success: true; balance: { available: number; currency: string; account_number: string; transactionCount?: number } }>(
      '/api/zerospend/auth/va-balance',
      token
    ).then(r => r.balance),

  // GET /api/zerospend/auth/va-transactions — Bitnob VA deposit transactions
  vaTransactions: (token: string, limit = 50) =>
    get<{ success: true; transactions: any[] }>(
      `/api/zerospend/auth/va-transactions?limit=${limit}`,
      token
    ).then(r => r.transactions),

  // POST /api/zerospend/auth/va-withdraw — send NGN out of the Bitnob VA (requires auth + 2FA)
  vaWithdraw: (token: string, twoFactorToken: string, body: { amount: number; bankCode: string; accountNumber: string; beneficiaryName: string; paymentReason?: string }) =>
    post<{ success: true; finalized: any }>(
      '/api/zerospend/auth/va-withdraw',
      body,
      token,
      { 'x-2fa-token': twoFactorToken }
    ),

  // GET /api/zerospend/cards — current user's cards
  cards: (token: string) =>
    get<{ success: true; cards: any[] }>('/api/zerospend/cards', token).then(r => r.cards),

  // POST /api/flipeet/rate — onramp rate
  onrampRate: (body: { asset: string; network: string; currency: string; country: string }) =>
    post('/api/flipeet/rate', body),

  // POST /api/flipeet/quote — onramp quote
  onrampQuote: (body: { asset: string; network: string; currency: string; country: string; amount: number; channel?: string }) =>
    post('/api/flipeet/quote', body),

  // POST /api/flipeet/offramp/rate — offramp rate
  offrampRate: (body: { asset: string; network: string; currency: string; country: string }) =>
    post('/api/flipeet/offramp/rate', body),

  // POST /api/flipeet/offramp/quote — offramp quote
  offrampQuote: (body: { asset: string; network: string; currency: string; country: string; amount: number; channel?: string }) =>
    post('/api/flipeet/offramp/quote', body),

  // Flipeet institution codes are required for Flipeet on/off-ramp orders.
  flipeetBanks: () =>
    get<{ success: true; banks: any[] }>('/api/flipeet/institutions?currency=NGN&country=NG').then(r => r.banks),

  flipeetResolveAccount: (accountNumber: string, bankCode: string) =>
    post<{ success: true; accountName?: string; accountNumber?: string; bankCode?: string }>(
      '/api/flipeet/institutions/lookup',
      { account_number: accountNumber, bank_code: bankCode, country: 'NG' }
    ),

  // POST /api/flipeet/initialize — create onramp order (requires auth + 2FA)
  onrampInitialize: (token: string, twoFactorToken: string, body: any) =>
    post('/api/flipeet/initialize', body, token, { 'x-2fa-token': twoFactorToken }),

  // POST /api/flipeet/offramp/initialize — create offramp order (requires auth + 2FA)
  offrampInitialize: (token: string, twoFactorToken: string, body: any) =>
    post('/api/flipeet/offramp/initialize', body, token, { 'x-2fa-token': twoFactorToken }),

  // GET /api/flipeet/status/:reference — poll order status
  orderStatus: (reference: string) => get<ZSOrderStatus>(`/api/flipeet/status/${reference}`),

  // POST /api/bitrefill/airtime/initialize — create airtime order via Bitrefill (requires auth + 2FA)
  airtimeInitialize: (token: string, twoFactorToken: string, body: { type?: string; amount: number; phone: string; network: string }) =>
    post('/api/bitrefill/airtime/initialize', body, token, { 'x-2fa-token': twoFactorToken }),

  // GET /api/bitrefill/airtime/:reference/status — poll airtime order status
  airtimeStatus: (reference: string, token?: string) => get<{ success: true; status: string; ngnAmount: number; usdcAmount: number; feeUsdc: number; totalUsdc: number; type: string; bundle?: string | null; phone: string; network: string; depositAddress: string; bitrefillStatus?: string; bitrefillInvoiceId?: string; createdAt: string; updatedAt: string }>(
    `/api/bitrefill/airtime/${encodeURIComponent(reference)}/status`,
    token
  ),

  // GET /api/bitrefill/catalog?tab=gaming|ai|entertainment|electricity
  catalog: (tab: string, token: string) =>
    get<{ success: true; tab: string; products: any[] }>(
      `/api/bitrefill/catalog?tab=${encodeURIComponent(tab)}`,
      token
    ).then(r => r.products),

  // POST /api/bitrefill/giftcard/initialize — create gift card order (requires auth + 2FA)
  giftcardInitialize: (token: string, twoFactorToken: string, body: { productId: string; packageId: string }) =>
    post('/api/bitrefill/giftcard/initialize', body, token, { 'x-2fa-token': twoFactorToken }),

  // GET /api/bitrefill/giftcard/:reference/status — poll gift card order status
  giftcardStatus: (reference: string, token?: string) =>
    get<any>(`/api/bitrefill/giftcard/${encodeURIComponent(reference)}/status`, token),

  // POST /api/bitrefill/electricity/initialize — create electricity bill order (requires auth + 2FA)
  electricityInitialize: (token: string, twoFactorToken: string, body: { productId: string; packageId: string; meterNumber: string }) =>
    post('/api/bitrefill/electricity/initialize', body, token, { 'x-2fa-token': twoFactorToken }),

  // GET /api/bitrefill/electricity/:reference/status — poll electricity order status
  electricityStatus: (reference: string, token?: string) =>
    get<any>(`/api/bitrefill/electricity/${encodeURIComponent(reference)}/status`, token),

  // GET /api/bitrefill/data/plans?network=Airtel — data bundles for a network
  dataPlans: (network: string, token?: string) =>
    get<{ success: true; network: string; available: boolean; plans: { id: string; value: string; ngnAmount: number; usdcAmount: number; feeUsdc: number; totalUsdc: number }[] }>(
      `/api/bitrefill/data/plans?network=${encodeURIComponent(network)}`,
      token
    ),

  // POST /api/bitrefill/data/initialize — create data order via Bitrefill (requires auth + 2FA)
  dataInitialize: (token: string, twoFactorToken: string, body: { packageId: string; phone: string; network: string }) =>
    post('/api/bitrefill/data/initialize', body, token, { 'x-2fa-token': twoFactorToken }),

  // GET /api/bitrefill/data/:reference/status — poll data order status
  dataStatus: (reference: string, token?: string) => get<{ success: true; status: string; ngnAmount: number; usdcAmount: number; feeUsdc: number; totalUsdc: number; type: string; bundle?: string | null; phone: string; network: string; depositAddress: string; bitrefillStatus?: string; bitrefillInvoiceId?: string; createdAt: string; updatedAt: string }>(
    `/api/bitrefill/data/${encodeURIComponent(reference)}/status`,
    token
  ),

  // GET /api/zerospend/banks — Nigerian bank list
  banks: () => get<{ success: true; banks: any[] }>('/api/zerospend/banks').then(r => r.banks),

  // GET /api/zerospend/banks/resolve — resolve account name for account_number + bank_code
  resolveAccount: (accountNumber: string, bankCode: string) =>
    get<{ success: true; accountName?: string; account_name?: string; accountNumber?: string; bankCode?: string }>(
      `/api/zerospend/banks/resolve?accountNumber=${encodeURIComponent(accountNumber)}&bankCode=${encodeURIComponent(bankCode)}`
    ),

  // POST /api/zerospend/auth/lookup-account — Bitnob account name lookup (fallback)
  lookupAccount: (accountNumber: string, bankCode: string, token?: string) =>
    post<{ success: true; accountName?: string; account_name?: string }>(
      '/api/zerospend/auth/lookup-account',
      { accountNumber, bankCode },
      token
    ),

  // POST /api/zerospend/auth/pin — start PIN setup (emails an OTP)
  startPinSetup: (token: string, pin: string) =>
    post<{ success: true; needsOtp: boolean }>('/api/zerospend/auth/pin', { pin }, token),

  // POST /api/zerospend/auth/pin/confirm — confirm the emailed OTP to save the PIN
  confirmPinSetup: (token: string, otp: string) =>
    post<{ success: true; user: ZSUser }>('/api/zerospend/auth/pin/confirm', { otp }, token),

  // GET /api/zerospend/recipients — saved recipients
  recipients: (token: string) =>
    get<{ success: true; recipients: any[] }>('/api/zerospend/recipients', token).then(r => r.recipients),

  // POST /api/zerospend/auth/2fa/authorize — mint a short-lived 2FA token (PIN or passkey)
  authorize2FA: (token: string, method: 'pin' | 'passkey', pin?: string) =>
    post<{ success: true; twoFactorToken: string }>(
      '/api/zerospend/auth/2fa/authorize',
      { method, ...(pin ? { pin } : {}) },
      token
    ),

  // POST /api/zerospend/transfers — send NGN out of the ZeroSpend balance (requires 2FA)
  transfer: (token: string, twoFactorToken: string, body: {
    amount: number
    account_number: string
    bank_code: string
    narration?: string
  }) =>
    post<{ success: true; simulated: boolean; transfer: { reference: string; status: string; amount: number; fee: number; totalDebited: number } }>(
      '/api/zerospend/transfers',
      body,
      token,
      { 'x-2fa-token': twoFactorToken }
    ),

  // POST /api/zerospend/recipients — link a bank account
  addRecipient: (token: string, body: { account_number: string; bank_code: string; bank_name?: string; country?: string; currency?: string }) =>
    post('/api/zerospend/recipients', body, token),

  // POST /api/zerospend/auth/migrate-va — clear old Flutterwave VA (requires 2FA)
  migrateVa: (token: string, twoFactorToken: string, oldAccountNumber?: string) =>
    post<{ success: true; user: ZSUser }>(
      '/api/zerospend/auth/migrate-va',
      { oldAccountNumber },
      token,
      { 'x-2fa-token': twoFactorToken }
    ),

  // Forgot password
  forgotPasswordSendOtp: (email: string) =>
    post('/api/zerospend/auth/forgot-password/send-otp', { email }),

  forgotPasswordCheckOtp: (email: string, otp: string) =>
    post('/api/zerospend/auth/forgot-password/check-otp', { email, otp }),

  forgotPasswordReset: (email: string, otp: string, newPassword: string) =>
    post('/api/zerospend/auth/forgot-password/reset', { email, otp, newPassword }),
}
