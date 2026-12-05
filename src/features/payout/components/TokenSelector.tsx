import { useState, useEffect } from 'react'
import { Search, Plus, ChevronDown } from 'lucide-react'
import type { SPLToken, SelectedToken } from '../types'
import { fetchJupiterTokens } from '../services/jupiter'
import TokenRow from './TokenRow'

interface TokenSelectorProps {
  selectedTokens: SelectedToken[]
  onAddToken: (token: SPLToken) => void
  onAmountChange: (index: number, amount: string) => void
  onRemoveToken: (index: number) => void
  validations: Record<string, any>
  onTokenClick?: (token: SelectedToken) => void
  activeToken?: SelectedToken | null
}

export default function TokenSelector({
  selectedTokens,
  onAddToken,
  onAmountChange,
  onRemoveToken,
  validations,
  onTokenClick,
  activeToken,
}: TokenSelectorProps) {
  const [search, setSearch] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const [availableTokens, setAvailableTokens] = useState<SPLToken[]>([])
  const [loadingTokens, setLoadingTokens] = useState(true)
  const [tokenError, setTokenError] = useState<string | null>(null)
  const selectedMints = new Set(selectedTokens.map(t => t.mint))

  useEffect(() => {
    fetchJupiterTokens()
      .then(setAvailableTokens)
      .catch((err) => {
        setTokenError(err?.message || 'Failed to load token list')
        console.error('[TokenSelector] Jupiter token list error:', err)
      })
      .finally(() => setLoadingTokens(false))
  }, [])

  const filteredTokens = availableTokens.filter(
    t => !selectedMints.has(t.mint) &&
      search &&
      (t.symbol?.toLowerCase().includes(search.toLowerCase()) ||
        t.name?.toLowerCase().includes(search.toLowerCase()))
  )

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-gray-900">Select Tokens (max 7)</h3>
        {selectedTokens.length > 0 && (
          <span className="text-sm text-gray-500">{selectedTokens.length}/7 tokens</span>
        )}
      </div>

      {selectedTokens.length > 0 && (
        <div className="space-y-2">
          {selectedTokens.map((token, index) => (
            <TokenRow
              key={token.mint}
              token={token}
              index={index}
              validation={validations[token.mint]}
              onAmountChange={onAmountChange}
              onRemove={onRemoveToken}
              onClick={() => onTokenClick?.(token)}
              isActive={activeToken?.mint === token.mint}
            />
          ))}
        </div>
      )}

      {selectedTokens.length < 7 && (
        <div className="relative">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                onFocus={() => setShowDropdown(true)}
                placeholder="Search tokens (e.g. BONK)..."
                className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-primary focus:border-primary outline-none"
              />
            </div>
            <button
              onClick={() => setShowDropdown(!showDropdown)}
              className="px-4 py-3 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors flex items-center gap-2"
            >
              <Plus size={18} strokeWidth={2} />
              <span>Add Token</span>
              <ChevronDown size={16} strokeWidth={2} />
            </button>
          </div>

          {showDropdown && (
            <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl border border-gray-200 shadow-lg z-50 max-h-96 overflow-y-auto">
              {!search ? (
                <div className="p-4 text-center text-gray-500 text-sm">
                  Search for tokens (e.g. BONK, SOL, USDC)
                </div>
              ) : loadingTokens && !tokenError ? (
                <div className="p-4 text-center text-gray-500 text-sm">Loading tokens...</div>
              ) : tokenError && !availableTokens.length ? (
                <div className="p-4 text-center text-red-500 text-sm">
                  {tokenError}
                </div>
              ) : filteredTokens.length === 0 ? (
                <div className="p-4 text-center text-gray-500 text-sm">
                  No tokens found matching "{search}"
                </div>
              ) : (
                filteredTokens.map(token => (
                  <button
                    key={token.mint}
                    onClick={() => {
                      onAddToken(token)
                      setSearch('')
                      setShowDropdown(false)
                    }}
                    className="w-full px-4 py-3 flex items-center gap-3 hover:bg-gray-50 transition-colors"
                  >
                    {token.logoURI && (
                      <img src={token.logoURI} alt={token.symbol} className="w-8 h-8 rounded-lg object-contain bg-gray-50" />
                    )}
                    <div className="flex-1 text-left">
                      <span className="font-medium text-gray-900">{token.symbol}</span>
                      <span className="text-xs text-gray-500 ml-2">{token.name}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {selectedTokens.length === 0 && (
        <div className="text-center py-8 text-gray-500">
          Add up to 7 SPL tokens to start a payout
        </div>
      )}
    </div>
  )
}
