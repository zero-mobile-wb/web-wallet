export type Stablecoin = 'USDC' | 'USDT'

// Match the CoinGecko token artwork already used in Wallet and Bills.
const logos: Record<Stablecoin, string> = {
  USDC: 'https://assets.coingecko.com/coins/images/6319/large/USD_Coin_icon.png',
  USDT: 'https://assets.coingecko.com/coins/images/325/large/Tether.png',
}

export default function StablecoinLogo({ symbol, size = 18, className = '' }: { symbol: Stablecoin; size?: number; className?: string }) {
  return <img src={logos[symbol]} alt={symbol} title={symbol} width={size} height={size} className={`inline-block shrink-0 rounded-full object-cover ${className}`} />
}
