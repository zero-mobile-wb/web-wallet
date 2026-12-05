import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'

interface Props {
  onDone: () => void
  defaultEmail?: string
}

type Step = 'email' | 'otp' | 'done'

export default function SetupModal({ onDone, defaultEmail }: Props) {
  const { setup, verifyOtp, login } = useAuth()
  const [step, setStep] = useState<Step>('email')
  const [mode, setMode] = useState<'setup' | 'login'>('setup')
  const [email, setEmail] = useState(defaultEmail || '')
  const [otp, setOtp] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      if (mode === 'setup') {
        await setup(email)
        setStep('otp')
      } else {
        await login(email, password)
        onDone()
      }
    } catch (e: any) {
      setError(e?.message || 'Operation failed. Try again.')
    } finally {
      setLoading(false)
    }
  }

  const verify = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await verifyOtp(email, otp, password)
      onDone()
    } catch (e: any) {
      setError(e?.message || 'Verification failed. Check your code.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {step === 'otp' ? (
        <>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-gray-700">Verify Email</h3>
            <button
              onClick={() => setStep('email')}
              className="text-xs text-gray-400 hover:text-black underline"
            >
              Change email
            </button>
          </div>
          <p className="text-xs text-gray-500 mb-4">
            A verification code was sent to <strong className="text-black font-medium">{email}</strong>.
            Enter it below to complete ZeroSpend setup.
          </p>

          <form onSubmit={verify} className="space-y-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={otp}
                onChange={e => setOtp(e.target.value)}
                className="flex-1 px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black outline-none"
                placeholder="6-digit code"
                required
                maxLength={6}
              />
              <button
                type="submit"
                disabled={loading}
                className="bg-black text-white px-4 py-2.5 rounded-lg font-medium hover:bg-gray-800 disabled:opacity-60"
              >
                {loading ? 'Verifying...' : 'Verify'}
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Set Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black outline-none"
                placeholder="Create password (8+ chars)"
                required
              />
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
          </form>
        </>
      ) : (
        <>
          <h3 className="text-sm font-semibold text-gray-700 mb-2">
            {mode === 'setup' ? 'Create ZeroSpend Account' : 'Log Into ZeroSpend'}
          </h3>
          <p className="text-xs text-gray-500 mb-4">
            {mode === 'setup'
              ? 'Register a new ZeroSpend account. You can use any email.'
              : 'Log into your existing ZeroSpend account.'}
          </p>

          <form onSubmit={submit} className="space-y-3">
            <div className="flex items-center gap-2">
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="flex-1 px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black outline-none"
                placeholder="Email address"
                required
              />
              <button
                type="button"
                onClick={() => setEmail(defaultEmail || '')}
                className="px-2 text-xs text-gray-500 hover:text-black"
                title="Use Privy email"
              >
                Use Privy email
              </button>
            </div>
            {mode === 'login' && (
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-black outline-none"
                  placeholder="Enter your password"
                  required
                />
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-black text-white py-2.5 rounded-lg font-medium hover:bg-gray-800 disabled:opacity-60"
            >
              {loading ? 'Please wait...' : mode === 'setup' ? 'Send Verification Code' : 'Log In'}
            </button>
            {error && <p className="text-xs text-red-600">{error}</p>}
          </form>

          <p className="text-xs text-gray-500 mt-3 text-center">
            {mode === 'setup' ? (
              <>
                Already have an account?{' '}
                <button onClick={() => setMode('login')} className="text-black underline">
                  Log in
                </button>
              </>
            ) : (
              <>
                New here?{' '}
                <button onClick={() => setMode('setup')} className="text-black underline">
                  Create account
                </button>
              </>
            )}
          </p>
        </>
      )}
    </div>
  )
}
