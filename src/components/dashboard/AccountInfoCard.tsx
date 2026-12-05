interface Props {
  walletAddress: string
  virtualAccount: {
    account_number: string
    bank_name: string
    bank_code: string
  } | null
}

export default function AccountInfoCard({ walletAddress, virtualAccount }: Props) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-gray-700">Account Details</h3>
        <span className="text-xs font-medium text-gray-400 uppercase tracking-wider">ZeroSpend</span>
      </div>
      <div className="space-y-3">
        <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50 border border-gray-100">
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wider">Wallet Address</p>
            <p className="text-sm font-mono text-black break-all">{walletAddress || '—'}</p>
          </div>
        </div>
        <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50 border border-gray-100">
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wider">Virtual Account</p>
            <p className="text-sm font-medium text-black">{virtualAccount?.account_number || '—'}</p>
          </div>
        </div>
        {virtualAccount && (
          <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50 border border-gray-100">
            <div>
              <p className="text-xs text-gray-500 uppercase tracking-wider">Bank</p>
              <p className="text-sm text-gray-600">{virtualAccount.bank_name}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
