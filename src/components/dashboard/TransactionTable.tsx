import { useState } from 'react'
import TransactionsTable from '../TransactionsTable'
import type { UnifiedTx } from '../../lib/transactionRows'

type Tab = 'web3' | 'virtual'

interface Props {
  web3Txs: UnifiedTx[]
  virtualTxs: UnifiedTx[]
}

// Dashboard "Recent Transactions" — same table (Reference/Type/Direction/
// Amount/Status/Date) as the /transactions page, for both the Web3 and
// Virtual Account (onramp/offramp/VA/send) tabs.
export default function TransactionTable({ web3Txs, virtualTxs }: Props) {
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
        {rows.length > 0 ? (
          <TransactionsTable rows={rows} />
        ) : (
          <div className="text-xs text-gray-500 text-center py-10">{emptyLabel}</div>
        )}
      </div>
    </div>
  )
}
