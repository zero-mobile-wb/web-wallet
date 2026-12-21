interface Props {
  balance: string
  symbol?: string
  logo?: string
}

export default function WalletBalanceCard({ balance, symbol = 'SOL', logo }: Props) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 sm:p-6">
      <div className="flex items-center gap-2 mb-3">
        {logo ? (
          <img src={logo} alt={symbol} className="w-6 h-6 rounded-full ring-1 ring-black/5" />
        ) : (
          <div className="w-6 h-6 rounded-full bg-gray-100" />
        )}
        <p className="text-sm text-gray-500 font-medium">{symbol}</p>
      </div>
      <p className="text-2xl sm:text-3xl font-bold text-black tabular-nums">{balance}</p>
      <p className="text-xs text-gray-400 mt-2">Self-custody wallet</p>
    </div>
  )
}