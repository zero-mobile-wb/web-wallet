import { useState, useEffect } from 'react'
import { ArrowLeft, Loader2, CheckCircle2 } from 'lucide-react'
import type { Bank } from '../types'

interface PayoutConfirmProps {
  quote: any
  onBack: () => void
  onSubmit: (recipient: { accountNumber: string; bankCode: string; bankName: string; name: string }) => void
  loading?: boolean
}

const NIGERIAN_BANKS: Bank[] = [
  { code: '044', name: 'Access Bank' },
  { code: '014', name: 'Afribank' },
  { code: '023', name: 'Citibank' },
  { code: '050', name: 'Ecobank' },
  { code: '040', name: 'Fidelity Bank' },
  { code: '011', name: 'First Bank' },
  { code: '214', name: 'First City Monument Bank' },
  { code: '070', name: 'FSDH Merchant Bank' },
  { code: '058', name: 'Guaranty Trust Bank' },
  { code: '030', name: 'Heritage Bank' },
  { code: '082', name: 'Keystone Bank' },
  { code: '076', name: 'Polaris Bank' },
  { code: '101', name: 'Providus Bank' },
  { code: '221', name: 'Stanbic IBTC Bank' },
  { code: '068', name: 'Standard Chartered Bank' },
  { code: '232', name: 'Sterling Bank' },
  { code: '100', name: 'SunTrust Bank' },
  { code: '032', name: 'Union Bank' },
  { code: '033', name: 'United Bank for Africa' },
  { code: '215', name: 'Unity Bank' },
  { code: '035', name: 'Wema Bank' },
  { code: '057', name: 'Zenith Bank' },
  { code: '090110', name: 'Opay' },
  { code: '090126', name: 'PalmPay' },
  { code: '090124', name: 'Kuda Bank' },
  { code: '090130', name: 'Moniepoint' },
]

export default function PayoutConfirm({ quote, onBack, onSubmit, loading }: PayoutConfirmProps) {
  const [accountNumber, setAccountNumber] = useState('')
  const [bankCode, setBankCode] = useState('')
  const [accountName, setAccountName] = useState('')
  const [resolving, setResolving] = useState(false)
  const [resolvedName, setResolvedName] = useState('')

  const selectedBank = NIGERIAN_BANKS.find(b => b.code === bankCode)

  useEffect(() => {
    if (accountNumber.length === 10 && bankCode) {
      resolveAccount()
    } else {
      setResolvedName('')
      setAccountName('')
    }
  }, [accountNumber, bankCode])

  const resolveAccount = async () => {
    if (!accountNumber || !bankCode) return
    setResolving(true)
    try {
      // In production, call your backend to resolve via Flipeet/NIBSS
      // const res = await fetch(`/api/payout/resolve-account?account=${accountNumber}&bank=${bankCode}`)
      // For now, mock
      setResolvedName(`Account ${accountNumber.slice(-4)}`)
      setAccountName(`Account ${accountNumber.slice(-4)}`)
    } catch {
      setResolvedName('Could not verify')
    } finally {
      setResolving(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!accountNumber || !bankCode || !accountName) return
    onSubmit({ accountNumber, bankCode, bankName: selectedBank?.name || '', name: accountName })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-gray-900">Recipient Bank Details</h3>
        <button type="button" onClick={onBack} className="text-sm text-primary hover:underline flex items-center gap-1">
          <ArrowLeft size={16} strokeWidth={2} />
          Back
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Bank</label>
          <select
            value={bankCode}
            onChange={e => setBankCode(e.target.value)}
            className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary focus:border-primary outline-none"
            required
          >
            <option value="">Select Bank</option>
            {NIGERIAN_BANKS.map(bank => (
              <option key={bank.code} value={bank.code}>{bank.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Account Number</label>
          <input
            type="text"
            value={accountNumber}
            onChange={e => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
            maxLength={10}
            placeholder="10-digit account number"
            className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary focus:border-primary outline-none"
            required
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Account Name</label>
          <div className="relative">
            <input
              type="text"
              value={accountName}
              onChange={e => setAccountName(e.target.value)}
              placeholder={resolving ? 'Resolving...' : resolvedName || 'Auto-filled after verification'}
              className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary focus:border-primary outline-none"
              required
              disabled={resolving}
            />
            {resolving && (
              <Loader2 size={18} strokeWidth={2} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />
            )}
            {resolvedName && !resolving && (
              <CheckCircle2 size={18} strokeWidth={2} className="absolute right-3 top-1/2 -translate-y-1/2 text-green-500" />
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-600">You send</span>
          <span className="font-medium">${quote?.totalUsdc?.toFixed(2)} USDC</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-600">Recipient gets</span>
          <span className="font-bold text-green-700">₦{quote?.estimatedNgn?.toLocaleString()}</span>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading || !accountNumber || !bankCode || !accountName}
        className="w-full py-3.5 rounded-xl bg-primary text-white font-medium hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {loading ? (
          <span className="flex items-center justify-center gap-2">
            <Loader2 size={18} strokeWidth={2} className="animate-spin" />
            Initiating Payout...
          </span>
        ) : (
          'Confirm & Initiate Payout'
        )}
      </button>
    </form>
  )
}