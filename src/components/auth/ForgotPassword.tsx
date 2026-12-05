import { useState } from 'react'
import { zerospendApi } from '../../services/zerospend'

type Step = 'email' | 'otp' | 'reset' | 'done'

interface Props {
  onDone: () => void
  onBack: () => void
}

export default function ForgotPassword({ onDone, onBack }: Props) {
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const sendOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await zerospendApi.forgotPasswordSendOtp(email)
      setStep('otp')
    } catch (e: any) {
      setError(e?.message || 'Failed to send code. Try again.')
    } finally {
      setLoading(false)
    }
  }

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await zerospendApi.forgotPasswordCheckOtp(email, otp)
      setStep('reset')
    } catch (e: any) {
      setError(e?.message || 'Invalid or expired code.')
    } finally {
      setLoading(false)
    }
  }

  const resetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      setLoading(false)
      return
    }
    try {
      await zerospendApi.forgotPasswordReset(email, otp, newPassword)
      setStep('done')
    } catch (e: any) {
      setError(e?.message || 'Reset failed. Try again.')
    } finally {
      setLoading(false)
    }
  }

  if (step === 'done') {
    return (
      <div className="max-w-md mx-auto flex flex-col items-center justify-center min-h-[400px] text-center">
        <h2 className="text-2xl font-bold mb-2">Password Reset</h2>
        <p className="text-gray-600 mb-6">
          Your password has been reset successfully. You can now log in with your new password.
        </p>
        <button
          onClick={onDone}
          className="w-full bg-black text-white py-3 rounded-lg font-medium hover:bg-gray-800 transition-colors"
        >
          Go to Login
        </button>
      </div>
    )
  }

  return (
    <div className="max-w-md mx-auto">
      <button onClick={onBack} className="text-sm text-gray-500 mb-4 inline-flex items-center gap-1">
        ← Back to login
      </button>

      {step === 'email' && (
        <>
          <h2 className="text-2xl font-bold mb-2">Forgot Password</h2>
          <p className="text-gray-600 mb-6">
            Enter your email and we'll send a verification code to reset your password.
          </p>

          <form onSubmit={sendOtp} className="space-y-4">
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

      {step === 'otp' && (
        <>
          <h2 className="text-2xl font-bold mb-2">Verify Code</h2>
          <p className="text-gray-600 mb-6">
            A code was sent to <strong>{email}</strong>. Enter it below.
          </p>

          <form onSubmit={verifyOtp} className="space-y-4">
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

      {step === 'reset' && (
        <>
          <h2 className="text-2xl font-bold mb-2">Reset Password</h2>
          <p className="text-gray-600 mb-6">
            Enter your new password for {email}.
          </p>

          <form onSubmit={resetPassword} className="space-y-4">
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
