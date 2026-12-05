import { useState } from 'react'
import { X, AlertCircle } from 'lucide-react'
import type { SelectedToken, TokenValidationResult } from '../types'

interface TokenRowProps {
  token: SelectedToken
  index: number
  validation?: TokenValidationResult
  onAmountChange: (index: number, amount: string) => void
  onRemove: (index: number) => void
  onClick?: () => void
  isActive?: boolean
}

export default function TokenRow({ token, index, validation, onAmountChange, onRemove, onClick, isActive }: TokenRowProps) {
  const [localAmount, setLocalAmount] = useState(token.amount)

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setLocalAmount(val)
    onAmountChange(index, val)
  }

  const enteredAmount = parseFloat(localAmount) || 0
  const isValid = validation?.valid
  const insufficientBalance = enteredAmount > 0 && enteredAmount > token.uiAmount

  const rowClass = `rounded-xl transition-colors border px-4 py-3 ${isActive ? 'border-green-500 ring-1 ring-green-500 ring-inset bg-white' : 'border-gray-100 bg-white hover:border-primary/20 hover:bg-gray-50'}`

  const errorMsg = insufficientBalance
    ? `Insufficient balance — have ${token.uiAmount.toFixed(4)} ${token.symbol}`
    : validation?.error

  return (
    <div className={rowClass} onClick={onClick}>
      <div className="flex items-center gap-3">
        {token.logoURI && (
          <img src={token.logoURI} alt={token.symbol} className="w-9 h-9 rounded-lg object-contain bg-gray-50 shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-gray-900 truncate">{token.symbol}</span>
            <span className="text-xs text-gray-500 truncate">{token.name}</span>
          </div>
          <div className="flex items-center gap-1 mt-0.5">
            <span className="text-xs text-gray-400">Balance: {token.uiAmount.toFixed(4)}</span>
            {isValid && <span className="text-xs text-green-600 bg-green-50 px-1.5 py-0.5 rounded">✓ Valid</span>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            type="number"
            step="0.000001"
            min="0"
            max={token.uiAmount > 0 ? token.uiAmount : 1000000}
            value={localAmount}
            onChange={handleChange}
            placeholder="Amount"
            className="w-24 px-2.5 py-2 text-sm border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary outline-none"
            onClick={e => e.stopPropagation()}
          />
          <button
            onClick={() => onRemove(index)}
            className="w-7 h-7 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors flex items-center justify-center shrink-0"
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mt-2 text-xs text-red-600 flex items-center gap-1">
          <AlertCircle size={12} strokeWidth={2} />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  )
}
