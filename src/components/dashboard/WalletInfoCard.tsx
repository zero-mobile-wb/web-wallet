interface Props {
  walletAddress: string
  virtualAccount: {
    account_number: string
    bank_name: string
    bank_code: string
  } | null
}

export default function WalletInfoCard({ walletAddress, virtualAccount }: Props) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6">
      <h3 className="text-sm font-semibold text-gray-700 mb-4">Wallet Details</h3>
      <div className="space-y-3">
        <div>
          <p className="text-xs text-gray-500 mb-1">Wallet Address</p>
          <p className="font-mono text-sm text-black break-all">{walletAddress || '—'}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 mb-1">Virtual Account Number</p>
          <p className="text-sm font-medium text-black break-all">
            {virtualAccount?.account_number || '—'}
          </p>
        </div>
        {virtualAccount && (
          <div>
            <p className="text-xs text-gray-500 mb-1">Bank</p>
            <p className="text-sm text-gray-600">{virtualAccount.bank_name}</p>
          </div>
        )}
      </div>
    </div>
  )
}
