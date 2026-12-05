import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { zerospendApi } from '../services/zerospend'
import { Clock, Send, ArrowLeftRight, Wallet } from 'lucide-react'

type TxKind = 'onramp' | 'offramp' | 'send' | 'card' | 'va'

export default function TransactionsPage() {
  const { account, token } = useAuth()
  const navigate = useNavigate()
  const [transactions, setTransactions] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<TxKind | 'all'>('all')
  const [vaBalance, setVaBalance] = useState<number | null>(null)
  const [wdAmount, setWdAmount] = useState('')
  const [wdAcct, setWdAcct] = useState('')
  const [wdBank, setWdBank] = useState('')
  const [wdName, setWdName] = useState('')
  const [wdStatus, setWdStatus] = useState('')

  useEffect(() => {
    if (!token) return
    const load = async () => {
      try {
        setLoading(true)
        const txs = await zerospendApi.transactions(token, 100)
        setTransactions(txs)
        // Prefer the per-VA balance when a Bitnob VA exists.
        if (account?.bitnobVirtualAccount?.account_number) {
          try {
            const bal = await zerospendApi.vaBalance(token)
            setVaBalance(bal.available || 0)
          } catch { setVaBalance(null) }
        } else {
          setVaBalance(null)
        }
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
  }, [token])

  const filtered = filter === 'all'
    ? transactions
    : transactions.filter((t: any) => t.kind === filter)

  const kindLabel = (k: TxKind | string, tx?: any) => {
    switch (k) {
      case 'onramp': return 'NGN Deposit'
      case 'offramp': return tx?.asset === 'NGN' ? 'Withdrawn from Virtual Account' : 'Withdrawal'
      case 'send': return 'NGN Sent'
      case 'card': return 'Card'
      case 'va': return 'NGN Received (Bitnob VA)'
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
      default: return 'bg-gray-50 text-gray-700 border-gray-100'
    }
  }

  const directionIcon = (d: string) => d === 'in' ? <Send size={16} className="text-green-600" /> : <ArrowLeftRight size={16} className="text-red-600" />


  const doWithdraw = async () => {
    if (!token) return
    setWdStatus('sending...')
    try {
      const res = await zerospendApi.vaWithdraw(token, { amount: Number(wdAmount), bankCode: wdBank, accountNumber: wdAcct, beneficiaryName: wdName })
      setWdStatus('success: ' + JSON.stringify(res))
      // Refresh the balance + history and let the sidebar update too.
      try {
        const bal = await zerospendApi.vaBalance(token)
        setVaBalance(bal.available || 0)
      } catch {}
      try {
        const txs = await zerospendApi.transactions(token, 100)
        setTransactions(txs)
      } catch {}
      setWdAmount(''); setWdAcct(''); setWdBank(''); setWdName('')
      window.dispatchEvent(new Event('zs:balance-refresh'))
    } catch (e: any) {
      setWdStatus('error: ' + (e?.message || String(e)))
    }
  }

  return (
    <main className="w-full px-6 py-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-black mb-1">Transaction History</h1>
        <p className="text-sm text-gray-500">View all your ZeroSpend transactions</p>
      </div>

      {/* Balance summary */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center">
            <Wallet size={24} className="text-gray-600" />
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wider">NGN Balance</p>
            <p className="text-lg font-bold text-black">₦{Number(vaBalance != null ? vaBalance : 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
            {account?.bitnobVirtualAccount?.account_number && (
              <p className="text-[10px] text-gray-400">VA {account.bitnobVirtualAccount.account_number}</p>
            )}
          </div>
        </div>
      </div>

      {/* Withdraw NGN */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 mb-6 space-y-3">
        <p className="text-sm font-semibold">Send NGN</p>
        <input className="border rounded px-3 py-2 w-full" placeholder="Amount (NGN)" value={wdAmount} onChange={e=>setWdAmount(e.target.value)} />
        <input className="border rounded px-3 py-2 w-full" placeholder="Account Number" value={wdAcct} onChange={e=>setWdAcct(e.target.value)} />
        <input className="border rounded px-3 py-2 w-full" placeholder="Bank Code" value={wdBank} onChange={e=>setWdBank(e.target.value)} />
        <input className="border rounded px-3 py-2 w-full" placeholder="Beneficiary Name" value={wdName} onChange={e=>setWdName(e.target.value)} />
        <button className="bg-black text-white px-4 py-2 rounded" onClick={doWithdraw}>Send</button>
        {wdStatus && <p className="text-xs text-gray-600 break-all">{wdStatus}</p>}
      </div>

      {/* Filters */}
      <div className="flex gap-2 mb-6">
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
        <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
          <Clock size={32} className="mx-auto text-gray-300 mb-3 animate-spin" />
          <p className="text-sm text-gray-500">Loading transactions…</p>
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
          <table className="w-full text-left">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase">Reference</th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase">Type</th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase">Direction</th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase">Amount</th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase">Status</th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-400 uppercase">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map((tx: any) => {
                const isIn = tx.direction === 'in'
                return (
                  <tr key={tx.reference} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-3 text-sm font-medium text-gray-900 truncate max-w-[200px]">
                      {tx.reference}
                    </td>
                    <td className="px-6 py-3 text-sm">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${kindColor(tx.kind)}`}>
                        {kindLabel(tx.kind, tx)}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-sm">
                      <span className={`flex items-center gap-1 ${isIn ? 'text-green-600' : 'text-red-600'}`}>
                        {directionIcon(tx.direction)}
                        {isIn ? 'In' : 'Out'}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-sm font-medium">
                      {isIn ? '+' : '-'}{isIn ? '' : ''}₦{Number(tx.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-6 py-3 text-sm">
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
                    <td className="px-6 py-3 text-sm text-gray-500">
                      {tx.createdAt ? new Date(tx.createdAt).toLocaleString() : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  )
}
