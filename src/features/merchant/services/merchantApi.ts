import { env } from '../../../lib/env'
import type {
  MerchantProfile,
  Invoice,
  Checkout,
  MerchantTransaction,
  MerchantStats,
  CreateInvoiceRequest,
  CreateCheckoutRequest,
} from '../types'

const ZS = env.zerospendUrl.replace(/\/$/, '')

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
    throw new Error(body?.error || body?.message || `Request failed (${res.status})`)
  }
  return body
}

async function get<T>(path: string, token?: string): Promise<T> {
  const res = await fetch(`${ZS}${path}`, { headers: headers(token) })
  return json<T>(res)
}

async function post<T>(path: string, body: any, token?: string): Promise<T> {
  const res = await fetch(`${ZS}${path}`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(body),
  })
  return json<T>(res)
}

async function patch<T>(path: string, body: any, token?: string): Promise<T> {
  const res = await fetch(`${ZS}${path}`, {
    method: 'PATCH',
    headers: headers(token),
    body: JSON.stringify(body),
  })
  return json<T>(res)
}

async function del<T>(path: string, token?: string): Promise<T> {
  const res = await fetch(`${ZS}${path}`, {
    method: 'DELETE',
    headers: headers(token),
  })
  return json<T>(res)
}

export const merchantApi = {
  // Merchant profile
  getProfile: (token: string) =>
    get<{ success: true; merchant: MerchantProfile }>('/api/zerospend/merchant/profile', token).then(r => r.merchant),

  createProfile: (token: string, profile: Omit<MerchantProfile, 'createdAt' | 'isActive'>) =>
    post<{ success: true; merchant: MerchantProfile }>('/api/zerospend/merchant/profile', profile, token),

  updateProfile: (token: string, profile: Partial<MerchantProfile>) =>
    patch<{ success: true; merchant: MerchantProfile }>('/api/zerospend/merchant/profile', profile, token),

  deleteProfile: (token: string) =>
    del<{ success: true }>('/api/zerospend/merchant/profile', token),

  toggleMerchant: (token: string, isMerchant: boolean) =>
    post<{ success: true; merchant: MerchantProfile | null }>('/api/zerospend/merchant/toggle', { isMerchant }, token),

  // Invoice (Crypto Deposit)
  createInvoice: (token: string, req: CreateInvoiceRequest) =>
    post<{ success: true; invoice: Invoice }>('/api/zerospend/merchant/invoice', req, token),

  getInvoices: (token: string, limit = 50) =>
    get<{ success: true; invoices: Invoice[] }>(`/api/zerospend/merchant/invoices?limit=${limit}`, token).then(r => r.invoices),

  getInvoice: (token: string, id: string) =>
    get<{ success: true; invoice: Invoice }>(`/api/zerospend/merchant/invoices/${id}`, token).then(r => r.invoice),

  deleteInvoice: (token: string, id: string) =>
    del<{ success: true; deletedId: string; reference: string }>(`/api/zerospend/merchant/invoices/${id}`, token),

  // Checkout (Hosted Payment Page)
  createCheckout: (token: string, req: CreateCheckoutRequest) =>
    post<{ success: true; checkout: Checkout }>('/api/zerospend/merchant/checkout', req, token),

  getCheckouts: (token: string, limit = 50) =>
    get<{ success: true; checkouts: Checkout[] }>(`/api/zerospend/merchant/checkouts?limit=${limit}`, token).then(r => r.checkouts),

  getCheckout: (token: string, id: string) =>
    get<{ success: true; checkout: Checkout }>(`/api/zerospend/merchant/checkouts/${id}`, token).then(r => r.checkout),

  deleteCheckout: (token: string, id: string) =>
    del<{ success: true; deletedId: string; reference: string }>(`/api/zerospend/merchant/checkouts/${id}`, token),

  // Unified transaction history
  getTransactions: (token: string, limit = 50) =>
    get<{ success: true; transactions: MerchantTransaction[] }>(
      `/api/zerospend/merchant/transactions?limit=${limit}`,
      token
    ).then(r => r.transactions),

  // Stats
  getStats: (token: string) =>
    get<{ success: true; stats: MerchantStats }>('/api/zerospend/merchant/stats', token).then(r => r.stats),

  // Directory (for customers to find merchants)
  searchMerchants: (query?: string, category?: string, lat?: number, lng?: number, radiusKm?: number) =>
    get<{ success: true; merchants: Array<MerchantProfile & { userId: string; email: string }> }>(
      `/api/zerospend/merchant/directory?${new URLSearchParams({ query: query || '', category: category || '', lat: String(lat || ''), lng: String(lng || ''), radiusKm: String(radiusKm || '') }).toString()}`
    ).then(r => r.merchants),

  // Reporting
  reportMerchant: (token: string, merchantUserId: string, reason: string) =>
    post<{ success: true }>('/api/zerospend/merchant/report', { merchantUserId, reason }, token),
}