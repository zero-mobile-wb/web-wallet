import { useAuth } from '../../contexts/AuthContext'

export default function Header() {
  const { account } = useAuth()

  return (
    <header className="border-b border-gray-200 bg-white">
      <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="text-xl font-bold tracking-tight text-black">Zero Wallet</span>
        </div>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-gray-50 border border-gray-100">
            <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Account</span>
            <span className="text-xs font-medium text-gray-600">{account?.email || '—'}</span>
          </div>
        </div>
      </div>
    </header>
  )
}
