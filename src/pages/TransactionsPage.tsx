import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import { useAuth } from '../contexts/AuthContext'
import { mapPrivyUser, isSolanaAddress } from '../lib/privy.tsx'
import { zerospendApi } from '../services/zerospend'
import { solanaApi } from '../services/solana'
import { Clock } from 'lucide-react'
import TransactionsTable from '../components/TransactionsTable'
import {
  type UnifiedTx,
  serverTxToUnified,
  vaTxToUnified,
  onchainToUnified,
  mergeUnified,
} from '../lib/transactionRows'

type TxFilter = 'all' | 'onramp' | 'offramp' | 'send' | 'va'

export default function TransactionsPage() {
  const { token, account } = useAuth()
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const address = isSolanaAddress(privyUser?.walletAddress)
    ? privyUser!.walletAddress!
    : isSolanaAddress(account?.walletAddress)
      ? account!.walletAddress!
      : ''
  const navigate = useNavigate()
  const [transactions, setTransactions] = useState<UnifiedTx[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<TxFilter>('all')

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true)
        const [serverTxs, vaTxs, onchain] = await Promise.all([
          token
            ? zerospendApi.transactions(token, 100).catch(() => [] as any[])
            : Promise.resolve([] as any[]),
          // Bitnob VA activity straight from the provider — merged with the
          // server ledger (deduped by reference) so VA deposits/withdrawals
          // show here even before the polling sync records them locally.
          token
            ? zerospendApi.vaTransactions(token, 50).catch(() => [] as any[])
            : Promise.resolve([] as any[]),
          address
            ? solanaApi.getRecentActivity(address, 30).catch(() => [] as any[])
            : Promise.resolve([] as any[]),
        ])
        setTransactions(
          mergeUnified(
            (serverTxs as any[]).map(serverTxToUnified),
            (vaTxs as any[]).map(vaTxToUnified),
            (onchain as any[]).map(onchainToUnified),
          )
        )
      } catch (e: any) {
        console.error('[Transactions] Load failed:', e?.message)
      } finally {
        setLoading(false)
      }
    }
    load()
    // Refetch when the tab regains focus so sends/deposits made elsewhere surface.
    const onFocus = () => { load() }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [token, address])

  const filtered = transactions.filter((t: UnifiedTx) => {
    switch (filter) {
      case 'all':
        return true
      case 'onramp':
        return (
          t.kind === 'onramp' ||
          (t.kind === 'va' && t.direction === 'in') ||
          (t.kind === 'onchain' && t.direction === 'in')
        )
      case 'offramp':
        return t.kind === 'offramp' || (t.kind === 'va' && t.direction === 'out')
      case 'send':
        return t.kind === 'send' || (t.kind === 'onchain' && t.direction === 'out')
      case 'va':
        return t.kind === 'va'
      default:
        return true
    }
  })

  return (
    <main className="w-full px-4 md:px-6 py-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-black mb-1">Transaction History</h1>
        <p className="text-sm text-gray-500">View all your Naira and on-chain transactions</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-6">
        {[
          { id: 'all', label: 'All' },
          { id: 'onramp', label: 'Deposits' },
          { id: 'offramp', label: 'Withdrawals' },
          { id: 'send', label: 'Sends' },
          { id: 'va', label: 'VA Deposits' },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id as TxFilter)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              filter === f.id
                ? 'bg-green-800 text-white'
                : 'border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-black'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Loading / Empty state */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden" aria-busy="true" aria-label="Loading transactions">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-100">
                  <th className="px-5 py-3 text-[11px] font-semibold text-gray-400 uppercase tracking-wider whitespace-nowrap">Transaction</th>
                  <th className="px-5 py-3 text-[11px] font-semibold text-gray-400 uppercase tracking-wider whitespace-nowrap">Amount</th>
                  <th className="px-5 py-3 text-[11px] font-semibold text-gray-400 uppercase tracking-wider whitespace-nowrap">Status</th>
                  <th className="px-5 py-3 text-[11px] font-semibold text-gray-400 uppercase tracking-wider whitespace-nowrap">Date</th>
                  <th className="px-5 py-3 text-right text-[11px] font-semibold text-gray-400 uppercase tracking-wider whitespace-nowrap"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-gray-100" />
                        <div>
                          <div className="h-4 w-32 bg-gray-100 rounded mb-2" />
                          <div className="h-3 w-40 bg-gray-100 rounded" />
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4"><div className="h-4 w-20 bg-gray-100 rounded" /></td>
                    <td className="px-5 py-4"><div className="h-6 w-24 bg-gray-100 rounded-full" /></td>
                    <td className="px-5 py-4">
                      <div className="h-4 w-24 bg-gray-100 rounded mb-2" />
                      <div className="h-3 w-16 bg-gray-100 rounded" />
                    </td>
                    <td className="px-5 py-4"><div className="ml-auto h-8 w-16 bg-gray-100 rounded-lg" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
          <Clock size={32} className="mx-auto text-gray-300 mb-3" />
          <h3 className="text-sm font-medium text-gray-900 mb-1">No transactions yet</h3>
          <p className="text-xs text-gray-500 mb-6">Your transaction history will appear here.</p>
          <button
            onClick={() => navigate('/wallet')}
            className="bg-green-800 text-white px-5 py-2 rounded-lg text-sm font-medium hover:bg-green-900"
          >
            Go to Wallet
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
          <TransactionsTable rows={filtered} />
        </div>
      )}
    </main>
  )
}
