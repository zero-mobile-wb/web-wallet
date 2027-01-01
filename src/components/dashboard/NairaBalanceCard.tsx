interface Props {
  balance: string
  accountNumber?: string | null
  refreshing?: boolean
}

export default function NairaBalanceCard({ balance, accountNumber, refreshing = false }: Props) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 sm:p-6">
      <p className="text-sm text-gray-500 mb-2">Naira Balance</p>
      <p className="text-2xl sm:text-3xl font-bold text-black tabular-nums break-words">{refreshing ? <span className="inline-block h-8 w-32 animate-pulse rounded bg-gray-100 align-middle" aria-label="Refreshing Naira balance" /> : balance}</p>
      {accountNumber ? (
        <p className="text-xs text-gray-400 mt-2">Virtual account {accountNumber}</p>
      ) : (
        <p className="text-xs text-gray-400 mt-2">Available balance</p>
      )}
    </div>
  )
}
