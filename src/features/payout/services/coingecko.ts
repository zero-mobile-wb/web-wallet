const CG_BASE = 'https://pro-api.coingecko.com/api/v3'
const API_KEY = import.meta.env.VITE_COINGECKO_API_KEY

function headers() {
  return {
    'Content-Type': 'application/json',
    'x-cg-pro-api-key': API_KEY,
  }
}

export async function getTokenPrices(ids: string[], vs = 'usd') {
  const res = await fetch(
    `${CG_BASE}/simple/price?ids=${ids.join(',')}&vs_currencies=${vs}&include_24hr_change=true&include_market_cap=true&include_last_updated_at=true`,
    { headers: headers() }
  )
  if (!res.ok) throw new Error('CoinGecko price fetch failed')
  return res.json()
}

export async function getTokenChart(id: string, days = 7, vs = 'usd') {
  const res = await fetch(
    `${CG_BASE}/coins/${id}/market_chart?vs_currency=${vs}&days=${days}`,
    { headers: headers() }
  )
  if (!res.ok) throw new Error('CoinGecko chart fetch failed')
  return res.json()
}

export async function getTokenInfo(id: string) {
  const res = await fetch(
    `${CG_BASE}/coins/${id}?localization=false&tickers=false&community_data=false&developer_data=false`,
    { headers: headers() }
  )
  if (!res.ok) throw new Error('CoinGecko info fetch failed')
  return res.json()
}

export async function searchTokens(query: string) {
  const res = await fetch(
    `${CG_BASE}/search?query=${encodeURIComponent(query)}`,
    { headers: headers() }
  )
  if (!res.ok) throw new Error('CoinGecko search failed')
  return res.json()
}

export function mapMintToCoinGeckoId(mint: string): string | null {
  const map: Record<string, string> = {
    'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v': 'usd-coin',
    'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB': 'tether',
    'So11111111111111111111111111111111111111112': 'solana',
    'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So': 'marinade-staked-sol',
    'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN': 'jupiter-exchange-solana',
    '7dHbWX3kTZZvQkZKvUYJXR7QY5QY5QY5QY5QY5QY5QY5': 'raydium',
    'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeA75c3e5o': 'orca',
  }
  return map[mint] || null
}