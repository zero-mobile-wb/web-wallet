import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'

interface Props {
  onDone: () => void
}

type Step = 'email' | 'otp' | 'done'

export default function ZerospendSetup({ onDone }: Props) {
  const { setup, verifyOtp, login, forgotPasswordSendOtp, forgotPasswordCheckOtp, forgotPasswordReset } = useAuth()
  const [step, setStep] = useState<Step>('email')
  const [mode, setMode] = useState<'setup' | 'login'>('setup')
  const [forgotStep, setForgotStep] = useState<'email' | 'otp' | 'reset' | 'done'>('email')
  const [showForgot, setShowForgot] = useState(false)
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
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

  const handleForgotSendOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await forgotPasswordSendOtp(email)
      setForgotStep('otp')
    } catch (e: any) {
      console.error('[ForgotPassword] Send OTP error:', e)
      setError('Server error sending verification code. Please try again later or contact support.')
    } finally {
      setLoading(false)
    }
  }

  const handleForgotVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await forgotPasswordCheckOtp(email, otp)
      setForgotStep('reset')
    } catch (e: any) {
      setError(e?.message || 'Invalid or expired code.')
    } finally {
      setLoading(false)
    }
  }

  const handleForgotReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      setLoading(false)
      return
    }
    try {
      await forgotPasswordReset(email, otp, newPassword)
      setShowForgot(false)
      setForgotStep('email')
      setEmail('')
      setOtp('')
      setNewPassword('')
      setConfirmPassword('')
      setError('')
    } catch (e: any) {
      setError(e?.message || 'Reset failed. Try again.')
    } finally {
      setLoading(false)
    }
  }

  if (showForgot) {
    return (
      <div className="max-w-md mx-auto">
        <button onClick={() => setShowForgot(false)} className="text-sm text-gray-500 mb-4 inline-flex items-center gap-1">
          ← Back to login
        </button>
        {forgotStep === 'email' && (
          <>
            <h2 className="text-2xl font-bold mb-2">Forgot Password</h2>
            <p className="text-gray-600 mb-6">
              Enter your email and we'll send a verification code to reset your password.
            </p>
            <form onSubmit={handleForgotSendOtp} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-black"
                  placeholder="Enter your email"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-black text-white py-3 rounded-lg font-medium hover:bg-gray-800 transition-colors disabled:opacity-60"
              >
                {loading ? 'Sending...' : 'Send Code'}
              </button>
              {error && <p className="text-sm text-red-600">{error}</p>}
            </form>
          </>
        )}
        {forgotStep === 'otp' && (
          <>
            <h2 className="text-2xl font-bold mb-2">Verify Code</h2>
            <p className="text-gray-600 mb-6">
              A code was sent to <strong>{email}</strong>. Enter it below.
            </p>
            <form onSubmit={handleForgotVerifyOtp} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Verification Code</label>
                <input
                  type="text"
                  value={otp}
                  onChange={e => setOtp(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-black"
                  placeholder="6-digit code"
                  required
                  maxLength={6}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-black text-white py-3 rounded-lg font-medium hover:bg-gray-800 transition-colors disabled:opacity-60"
              >
                {loading ? 'Verifying...' : 'Verify Code'}
              </button>
              {error && <p className="text-sm text-red-600">{error}</p>}
            </form>
          </>
        )}
        {forgotStep === 'reset' && (
          <>
            <h2 className="text-2xl font-bold mb-2">Reset Password</h2>
            <p className="text-gray-600 mb-6">
              Enter your new password for {email}.
            </p>
            <form onSubmit={handleForgotReset} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">New Password</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-black"
                  placeholder="New password (8+ chars)"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Confirm Password</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-black"
                  placeholder="Confirm new password"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-black text-white py-3 rounded-lg font-medium hover:bg-gray-800 transition-colors disabled:opacity-60"
              >
                {loading ? 'Resetting...' : 'Reset Password'}
              </button>
              {error && <p className="text-sm text-red-600">{error}</p>}
            </form>
          </>
        )}
      </div>
    )
  }

  if (step === 'otp') {
    return (
      <div className="max-w-md mx-auto">
        <h2 className="text-2xl font-bold mb-2">Verify Email</h2>
        <p className="text-gray-600 mb-6">
          A verification code was sent to <strong>{email}</strong>. Enter it below to complete setup.
        </p>

        <form onSubmit={verify} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Verification Code</label>
            <input
              type="text"
              value={otp}
              onChange={e => setOtp(e.target.value)}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-black"
              placeholder="6-digit code"
              required
              maxLength={6}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Set Password</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-black"
              placeholder="Create a password (8+ chars)"
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-black text-white py-3 rounded-lg font-medium hover:bg-gray-800 transition-colors disabled:opacity-60"
          >
            {loading ? 'Verifying...' : 'Verify & Continue'}
          </button>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </form>

        <p className="text-xs text-gray-400 mt-6 text-center">
          Didn't receive a code?{' '}
          <button onClick={() => setStep('email')} className="underline text-black">Request again</button>
        </p>
      </div>
    )
  }

  return (
    <div className="max-w-md mx-auto">
      <h2 className="text-2xl font-bold mb-2">
        {mode === 'setup' ? 'ZeroSpend Setup' : 'ZeroSpend Login'}
      </h2>
      <p className="text-gray-600 mb-6">
        {mode === 'setup'
          ? 'Create your ZeroSpend account to receive Naira and settle funds.'
          : 'Log in to your existing ZeroSpend account.'}
      </p>

      <form onSubmit={submit} className="space-y-4">
        {mode === 'setup' && (
          <p className="text-sm text-gray-500 -mt-2 mb-2">
            Use a different email for ZeroSpend
          </p>
        )}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Email Address</label>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-black"
            placeholder="Enter your email"
            required
          />
        </div>
        {mode === 'login' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Password</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-black"
              placeholder="Enter your password"
              required
            />
          </div>
        )}
        <button
          type="submit"
          disabled={loading}
          className="w-full bg-black text-white py-3 rounded-lg font-medium hover:bg-gray-800 transition-colors disabled:opacity-60"
        >
          {loading ? 'Please wait...' : mode === 'setup' ? 'Send Verification Code' : 'Log In'}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>

      <p className="text-sm text-gray-500 mt-6 text-center">
        {mode === 'setup' ? (
          <>
            Already have an account?{' '}
            <button onClick={() => setMode('login')} className="underline text-black">Log in</button>
          </>
        ) : (
          <>
            New here?{' '}
            <button onClick={() => setMode('setup')} className="underline text-black">Create account</button>
            <br />
            <button onClick={() => setShowForgot(true)} className="underline text-red-600">Forgot password?</button>
          </>
        )}
      </p>
    </div>
  )
}
