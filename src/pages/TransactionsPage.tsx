import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import { useAuth } from '../contexts/AuthContext'
import { mapPrivyUser, isSolanaAddress } from '../lib/privy.tsx'
import { zerospendApi } from '../services/zerospend'
import { solanaApi } from '../services/solana'
import { Clock, Send, ArrowLeftRight } from 'lucide-react'

type TxKind = 'onramp' | 'offramp' | 'send' | 'card' | 'va' | 'onchain'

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
  const [transactions, setTransactions] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<TxKind | 'all'>('all')

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true)
        const [serverTxs, onchain] = await Promise.all([
          token
            ? zerospendApi.transactions(token, 100).catch(() => [] as any[])
            : Promise.resolve([] as any[]),
          address
            ? solanaApi.getRecentActivity(address, 30).catch(() => [] as any[])
            : Promise.resolve([] as any[]),
        ])
        const onchainTxs = (onchain as any[]).map((a: any) => ({
          reference: a.signature ? `${a.signature.slice(0, 8)}…${a.signature.slice(-8)}` : 'onchain',
          kind: 'onchain',
          label: a.label,
          direction: a.type === 'in' ? 'in' : 'out',
          amount: a.amount,
          onchain: true,
          status: 'completed',
          createdAt: a.date,
        }))
        const merged = [...serverTxs, ...onchainTxs].sort(
          (a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        )
        setTransactions(merged)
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

  const filtered = filter === 'all'
    ? transactions
    : transactions.filter((t: any) => {
        if (t.kind === filter) return true
        if (t.onchain) {
          if (filter === 'send') return t.direction === 'out'
          if (filter === 'onramp') return t.direction === 'in'
        }
        return false
      })

  const kindLabel = (k: TxKind | string, tx?: any) => {
    switch (k) {
      case 'onramp': return 'NGN Deposit'
      case 'offramp': return tx?.asset === 'NGN' ? 'Withdrawn from Virtual Account' : 'Withdrawal'
      case 'send': return 'NGN Sent'
      case 'card': return 'Card'
      case 'va': return 'NGN Received (Bitnob VA)'
      case 'onchain': return tx?.label || 'On-chain'
      default: return k
    }
  }

  const kindColor = (k: TxKind | string) => {
    switch (k) {
      case 'onramp': return 'bg-green-50 text-green-700 border-green-100'
      case 'offramp': return 'bg-red-50 text-red-700 border-red-100'
      case 'send': return 'bg-amber-50 text-amber-700 border-amber-100'
      case 'card': return 'bg-purple-50 text-purple-700 border-purple-100'
      case 'va': return 'bg-green-50 text-green-700 border-green-100'
      case 'onchain': return 'bg-sky-50 text-sky-700 border-sky-100'
      default: return 'bg-gray-50 text-gray-700 border-gray-100'
    }
  }

  const directionIcon = (d: string) => d === 'in' ? <Send size={16} className="text-green-600" /> : <ArrowLeftRight size={16} className="text-red-600" />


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
            onClick={() => setFilter(f.id as TxKind | 'all')}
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

      {/* Empty state */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden" aria-busy="true" aria-label="Loading transactions">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Reference</th>
                  <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Type</th>
                  <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Direction</th>
                  <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Amount</th>
                  <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Status</th>
                  <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-6 py-4"><div className="h-4 w-40 bg-gray-100 rounded" /></td>
                    <td className="px-6 py-4"><div className="h-5 w-24 bg-gray-100 rounded-full" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-14 bg-gray-100 rounded" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-20 bg-gray-100 rounded" /></td>
                    <td className="px-6 py-4"><div className="h-5 w-20 bg-gray-100 rounded-full" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-32 bg-gray-100 rounded" /></td>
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
          <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Reference</th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Type</th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Direction</th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Amount</th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Status</th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase whitespace-nowrap">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map((tx: any) => {
                const isIn = tx.direction === 'in'
                return (
                  <tr key={tx.reference} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-3 text-sm font-medium text-gray-900 whitespace-nowrap">
                      {tx.reference}
                    </td>
                    <td className="px-6 py-3 text-sm whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${kindColor(tx.kind)}`}>
                        {kindLabel(tx.kind, tx)}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-sm whitespace-nowrap">
                      <span className={`flex items-center gap-1 ${isIn ? 'text-green-600' : 'text-red-600'}`}>
                        {directionIcon(tx.direction)}
                        {isIn ? 'In' : 'Out'}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-sm font-medium whitespace-nowrap">
                      {tx.onchain
                        ? <>{isIn ? '+' : '-'}{tx.amount}</>
                        : <>{isIn ? '+' : '-'}{isIn ? '' : ''}₦{Number(tx.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</>}
                    </td>
                    <td className="px-6 py-3 text-sm whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        tx.status === 'successful' || tx.status === 'completed' || tx.status === 'sent'
                          ? 'bg-green-50 text-green-700 border-green-100'
                          : tx.status === 'failed' || tx.status === 'error'
                          ? 'bg-red-50 text-red-700 border-red-100'
                          : 'bg-gray-50 text-gray-700 border-gray-100'
                      }`}>
                        {tx.status || 'Pending'}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-sm text-gray-500 whitespace-nowrap">
                      {tx.createdAt ? new Date(tx.createdAt).toLocaleString() : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </main>
  )
}
