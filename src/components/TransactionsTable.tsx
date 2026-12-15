import { Send, ArrowLeftRight } from 'lucide-react'
import {
  type UnifiedTx,
  kindPillClass,
  statusLabel,
  statusPillClass,
} from '../lib/transactionRows'

// The one transaction table used by both /transactions and the Dashboard
// "Recent Transactions" card: Reference | Type | Direction | Amount | Status | Date.
export default function TransactionsTable({ rows }: { rows: UnifiedTx[] }) {
  return (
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
          {rows.map((tx) => {
            const isIn = tx.direction === 'in'
            return (
              <tr key={tx.reference} className="hover:bg-gray-50/50 transition-colors">
                <td className="px-6 py-3 text-sm font-medium text-gray-900 whitespace-nowrap">
                  {tx.reference}
                </td>
                <td className="px-6 py-3 text-sm whitespace-nowrap">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${kindPillClass(tx.kind)}`}>
                    {tx.label}
                  </span>
                </td>
                <td className="px-6 py-3 text-sm whitespace-nowrap">
                  <span className={`flex items-center gap-1 ${isIn ? 'text-green-600' : 'text-red-600'}`}>
                    {isIn ? <Send size={16} className="text-green-600" /> : <ArrowLeftRight size={16} className="text-red-600" />}
                    {isIn ? 'In' : 'Out'}
                  </span>
                </td>
                <td className="px-6 py-3 text-sm font-medium whitespace-nowrap">
                  <div>{isIn ? '+' : '−'}{tx.amountText}</div>
                  {tx.fiatText && (
                    <div className="text-xs font-normal text-gray-400">{tx.fiatText}</div>
                  )}
                </td>
                <td className="px-6 py-3 text-sm whitespace-nowrap">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${statusPillClass(tx.status)}`}>
                    {statusLabel(tx.status)}
                  </span>
                </td>
                <td className="px-6 py-3 text-sm text-gray-500 whitespace-nowrap">
                  {tx.date ? new Date(tx.date).toLocaleString() : '—'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
