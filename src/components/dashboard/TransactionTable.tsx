import { useState } from 'react'
import TransactionsTable from '../TransactionsTable'
import type { UnifiedTx } from '../../lib/transactionRows'

type Tab = 'web3' | 'virtual'

interface Props {
  web3Txs: UnifiedTx[]
  virtualTxs: UnifiedTx[]
  refreshing?: boolean
}

// Dashboard "Recent Transactions" — same table (Reference/Type/Direction/
// Amount/Status/Date) as the /transactions page, for both the Web3 and
// Virtual Account (onramp/offramp/VA/send) tabs.
export default function TransactionTable({ web3Txs, virtualTxs, refreshing = false }: Props) {
  const [tab, setTab] = useState<Tab>('virtual')

  const rows = tab === 'web3' ? web3Txs : virtualTxs
  const emptyLabel = tab === 'web3' ? 'No on-chain activity yet' : 'No virtual account activity yet'

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-sm font-semibold text-gray-700">Recent Transactions</h3>
        <div className="flex gap-1 bg-gray-100 rounded-lg p-0.5 shrink-0">
          <button
            onClick={() => setTab('web3')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              tab === 'web3' ? 'bg-green-800 text-white' : 'text-gray-600 hover:text-black'
            }`}
          >
            Web3
          </button>
          <button
            onClick={() => setTab('virtual')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              tab === 'virtual' ? 'bg-green-800 text-white' : 'text-gray-600 hover:text-black'
            }`}
          >
            Virtual Account
          </button>
        </div>
      </div>

      <div className="max-h-[400px] overflow-y-auto overflow-x-hidden">
        {refreshing ? (
          <div className="animate-pulse divide-y divide-gray-100" role="status" aria-label="Refreshing transactions">
            {Array.from({ length: 5 }).map((_, index) => <div key={index} className="flex items-center gap-3 px-3 py-4 sm:px-5">
              <span className="h-9 w-9 shrink-0 rounded-full bg-gray-100" />
              <span className="min-w-0 flex-1"><span className="block h-3 w-36 max-w-full rounded bg-gray-100" /><span className="mt-2 block h-2.5 w-24 rounded bg-gray-100" /></span>
              <span className="h-3 w-20 rounded bg-gray-100" />
              <span className="hidden h-5 w-20 rounded-full bg-gray-100 sm:block" />
            </div>)}
          </div>
        ) : rows.length > 0 ? (
          <TransactionsTable rows={rows} />
        ) : (
          <div className="text-xs text-gray-500 text-center py-10">{emptyLabel}</div>
        )}
      </div>
    </div>
  )
}
