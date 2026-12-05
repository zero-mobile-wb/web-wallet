import type { PayoutInitiateRequest, PayoutInitiateResponse, PayoutStatus } from '../types'

const API_BASE = import.meta.env.VITE_API_BASE || ''

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data
}

export async function initiatePayout(payload: PayoutInitiateRequest): Promise<PayoutInitiateResponse> {
  return request<PayoutInitiateResponse>('/api/payout/initiate', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function getPayoutStatus(reference: string): Promise<PayoutStatus> {
  return request<PayoutStatus>(`/api/payout/status/${reference}`)
}

export async function retryPayout(reference: string): Promise<PayoutStatus> {
  return request<PayoutStatus>(`/api/payout/retry/${reference}`, { method: 'POST' })
}