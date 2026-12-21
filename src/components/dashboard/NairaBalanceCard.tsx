interface Props {
  balance: string
  accountNumber?: string | null
}

export default function NairaBalanceCard({ balance, accountNumber }: Props) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 sm:p-6">
      <p className="text-sm text-gray-500 mb-2">Naira Balance</p>
      <p className="text-2xl sm:text-3xl font-bold text-black tabular-nums break-words">{balance}</p>
      {accountNumber ? (
        <p className="text-xs text-gray-400 mt-2">Virtual account {accountNumber}</p>
      ) : (
        <p className="text-xs text-gray-400 mt-2">Available balance</p>
      )}
    </div>
  )
}