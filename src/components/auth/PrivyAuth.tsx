import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import mockImg from '../../assets/mock.png'
import PasskeyCreateWallet from './PasskeyCreateWallet'

export default function PrivyAuth() {
  const { ready, authenticated, login } = usePrivy()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [isLoggingIn, setIsLoggingIn] = useState(false)

  // Navigate only once Privy confirms a completed login (after the modal).
  useEffect(() => {
    if (ready && authenticated) {
      navigate('/dashboard', { replace: true })
    }
  }, [ready, authenticated, navigate])

  const handleLogin = async () => {
    setIsLoggingIn(true)
    setError(null)
    try {
      await login({ loginMethods: ['email'], walletChainType: 'solana-only' })
    } catch (e: any) {
      setIsLoggingIn(false)
      console.error('[Privy] Login error:', e)
      setError(e?.message || 'Failed to open Privy login. Try again.')
    }
  }

  const onWalletCreated = () => {
    navigate('/dashboard', { replace: true })
  }

  return (
    <div className="min-h-screen bg-white text-black grid lg:grid-cols-2">
      {/* Left — brand + connect */}
      <div className="flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-12 order-2 lg:order-1">
        <div className="max-w-sm w-full mx-auto">
          <h1 className="text-3xl sm:text-4xl font-bold leading-tight">Your money, connected.</h1>
          <p className="text-sm text-gray-500 mt-3">Sign in to open your non-custodial wallet.</p>

          <button
            disabled={!ready || isLoggingIn}
            onClick={handleLogin}
            className="mt-10 w-full bg-green-800 text-white py-3.5 rounded-lg font-medium hover:bg-green-900 transition-colors disabled:opacity-60"
          >
            {!ready ? 'Initializing…' : isLoggingIn ? 'Opening Privy…' : 'Connect with Privy'}
          </button>

          <div className="mt-8 flex items-center gap-4 text-gray-400 text-sm">
            <span className="w-full border-t border-gray-200"></span>
            <span className="whitespace-nowrap">or</span>
            <span className="w-full border-t border-gray-200"></span>
          </div>

          <PasskeyCreateWallet onCreated={onWalletCreated} />

          {error && <p className="text-sm text-red-600 mt-4">{error}</p>}
        </div>
      </div>

      {/* Right — image */}
      <div className="order-1 lg:order-2 bg-gray-50 p-4 sm:p-6 lg:py-6 lg:pr-6 lg:pl-0 flex items-center">
        <img
          src={mockImg}
          alt="Zero Wallet preview"
          className="w-full rounded-2xl object-cover max-h-[70vh] lg:max-h-[85vh] shadow-sm"
        />
      </div>
    </div>
  )
}
