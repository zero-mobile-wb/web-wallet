import { useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import { mapPrivyUser } from '../../lib/privy.tsx'
import { useAuth } from '../../contexts/AuthContext'
import { merchantApi } from '../../features/merchant/services/merchantApi'
import SquareMorphLoader from '../SquareMorphLoader'

export default function Header() {
  const { account, refetchProfile } = useAuth()
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const navigate = useNavigate()
  const [isToggling, setIsToggling] = useState(false)
  const [toggleLabel, setToggleLabel] = useState('')

  const isMerchantActive = account?.isMerchant && account?.merchantProfile?.isActive
  const hasMerchantProfile = account?.merchantProfile != null

  const handleToggle = useCallback(async () => {
    if (!account?.token || isToggling) return
    
    // If not a merchant yet, navigate to onboarding instead of calling API
    if (!isMerchantActive) {
      if (!hasMerchantProfile) {
        navigate('/merchant/onboarding')
        return
      }
      // Has profile but inactive - activate it
    }

    setIsToggling(true)
    const goingToMerchant = !isMerchantActive
    setToggleLabel(goingToMerchant ? 'Switching to merchant mode…' : 'Switching to personal mode…')
    try {
      const newState = goingToMerchant
      await merchantApi.toggleMerchant(account.token, newState)
      await refetchProfile()
      if (newState) {
        navigate('/merchant/dashboard')
      } else {
        navigate('/dashboard')
      }
    } catch (e) {
      console.error('[Header] Merchant toggle failed:', e)
      alert('Failed to toggle merchant mode')
    } finally {
      setIsToggling(false)
    }
  }, [account, isMerchantActive, hasMerchantProfile, isToggling, refetchProfile, navigate])

  return (
    <header className="app-header border-b border-gray-200 bg-white print:hidden">
      {isToggling && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/85 backdrop-blur-sm">
          <SquareMorphLoader label={toggleLabel} />
        </div>
      )}
      <div className="px-6 py-4 flex items-center justify-between">
        {/* Fixed title - always "Zero Wallet" */}
        <div className="flex items-center gap-4 flex-shrink-0">
          <span className="text-xl font-bold tracking-tight text-black">Zero Wallet</span>
        </div>

        <div className="flex items-center gap-4 ml-auto">
          {/* Account info beside Privy email */}
          <div className="items-center gap-3 hidden lg:flex">
            <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-gray-50 border border-gray-100">
              <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Account</span>
              <span className="text-xs font-medium text-gray-600 truncate max-w-[180px]">{account?.email || '—'}</span>
            </div>
            <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-gray-50 border border-gray-100">
              <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Privy</span>
              <span className="text-xs font-medium text-gray-600 truncate max-w-[180px]">{privyUser?.email || '—'}</span>
            </div>
          </div>

          {/* Merchant Toggle - on the far right */}
          <div className="flex items-center gap-3 flex-shrink-0">
            <span className="text-xs font-medium text-gray-500 uppercase tracking-wider hidden sm:block">
              Merchant Mode
            </span>
            <button
              onClick={handleToggle}
              disabled={isToggling}
              role="switch"
              aria-checked={isMerchantActive}
              aria-label={isMerchantActive ? 'Disable merchant mode' : 'Enable merchant mode'}
              className={`relative w-11 h-6 rounded-full transition-colors duration-200 flex items-center px-1 shrink-0 ${
                isMerchantActive ? 'bg-green-600' : 'bg-gray-200'
              } ${isToggling ? 'opacity-50 cursor-wait' : 'hover:opacity-80'}`}
            >
              <span
                className={`w-4 h-4 rounded-full bg-white shadow-md transition-transform duration-200 ${
                  isMerchantActive ? 'translate-x-full' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
