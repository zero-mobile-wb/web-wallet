import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { ArrowRight, CheckCircle2, Info, Loader2, Wallet, X, Eye, EyeOff } from 'lucide-react'
import safeImg from '../../assets/safe.png'
interface Props {
  onDone: () => void
  defaultEmail?: string
}

type Step = 'email' | 'otp' | 'success'

const PW_INPUT =
  'w-full px-4 py-3 pr-11 rounded-xl border border-border text-text placeholder:text-textLight focus:ring-2 focus:ring-primary focus:border-primary outline-none transition-all'
const PW_LABEL = 'block text-xs font-semibold text-textLight uppercase tracking-wider mb-1.5'

function PasswordField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  const [show, setShow] = useState(false)
  return (
    <div>
      {label && <label className={PW_LABEL}>{label}</label>}
      <div className="relative">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={PW_INPUT}
          placeholder={placeholder}
          required
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-textLight hover:text-text transition-colors"
        >
          {show ? <EyeOff size={18} strokeWidth={2} /> : <Eye size={18} strokeWidth={2} />}
        </button>
      </div>
    </div>
  )
}

export default function ZerospendSetupModal({ onDone, defaultEmail }: Props) {
  const {
    setup,
    verifyOtp,
    login,
    forgotPasswordSendOtp,
    forgotPasswordCheckOtp,
    forgotPasswordReset,
  } = useAuth()
  const [step, setStep] = useState<Step>('email')
  const [mode, setMode] = useState<'setup' | 'login'>('setup')
  const [forgotStep, setForgotStep] = useState<'email' | 'otp' | 'reset' | 'done'>('email')
  const [showForgot, setShowForgot] = useState(false)
  const [email, setEmail] = useState(defaultEmail || '')
  const [otp, setOtp] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [isMobile, setIsMobile] = useState<boolean | null>(null)

  useEffect(() => {
    setIsMobile(window.innerWidth < 768)
    const onResize = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const mobile = isMobile === true

  const submit = useCallback(
    async (e: React.FormEvent) => {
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
      } catch (err: any) {
        // If the account is unverified, the server asks for OTP — move to OTP step.
        if (err?.needsOtp || err?.message?.includes('needsOtp') || err?.message?.includes('not verified')) {
          setStep('otp')
          setError('')
        } else {
          setError(err?.message || 'Operation failed. Try again.')
        }
      } finally {
        setLoading(false)
      }
    },
    [email, mode, password, setup, login]
  )

  const verify = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      setLoading(true)
      setError('')
      try {
        await verifyOtp(email, otp, password)
        onDone()
      } catch (err: any) {
        setError(err?.message || 'Verification failed. Check your code.')
      } finally {
        setLoading(false)
      }
    },
    [email, otp, password, verifyOtp, onDone]
  )

  const handleForgotSendOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await forgotPasswordSendOtp(email)
      setForgotStep('otp')
    } catch (err: any) {
      setError(err?.message || 'Failed to send code.')
    } finally {
      setLoading(false)
    }
  }

  const handleForgotCheckOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await forgotPasswordCheckOtp(email, otp)
      setForgotStep('reset')
    } catch (err: any) {
      setError(err?.message || 'Invalid or expired code.')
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
    } catch (err: any) {
      setError(err?.message || 'Reset failed. Try again.')
    } finally {
      setLoading(false)
    }
  }

  const primaryBtn =
    'w-full flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-primary text-white font-medium text-sm transition-all shadow-md hover:shadow-lg hover:bg-primary/90 disabled:opacity-60 disabled:cursor-not-allowed'
  const inputCls =
    'w-full px-4 py-3 rounded-xl border border-border text-text placeholder:text-textLight focus:ring-2 focus:ring-primary focus:border-primary outline-none transition-all'
  const labelCls = 'block text-xs font-semibold text-textLight uppercase tracking-wider mb-1.5'

  const header = (
    <div className="flex flex-col items-start gap-1">
      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0">
        <Wallet size={20} />
      </div>
    </div>
  )

  const closeBtn = (
    <button
      onClick={onDone}
      className="w-8 h-8 rounded-lg border border-border text-text hover:bg-gray-50 flex items-center justify-center transition-colors"
    >
      <X size={18} strokeWidth={2} />
    </button>
  )

  if (showForgot) {
    return (
      <div className="fixed inset-0 z-50" onClick={onDone}>
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm transition-opacity duration-300" />
        <div
          className={`
            w-[calc(100%-2rem)] max-w-lg md:w-[600px] md:h-[600px] md:max-w-[600px]
            absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2
            bg-background rounded-2xl border border-border shadow-2xl
           
          `}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-full px-6 pt-6 pb-2 flex items-center justify-between">
            <div className="flex flex-col items-start gap-1">
              <button
                onClick={() => setShowForgot(false)}
                className="text-xs font-medium text-primary hover:text-primary/80 underline underline-offset-4"
              >
                ← Back to login
              </button>
              <h2 className="text-lg font-bold text-text mb-0.5">Forgot Password</h2>
            </div>
            {closeBtn}
          </div>

          <div className="w-full px-6 pb-8 overflow-y-auto">
            {forgotStep === 'email' && (
              <>
                <p className="text-sm text-textLight mb-6">
                  Enter your email and we&apos;ll send a verification code to reset your password.
                </p>
                <form onSubmit={handleForgotSendOtp} className="space-y-4">
                  <div>
                    <label className={labelCls}>Email Address</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputCls}
                      placeholder="Enter your email"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className={primaryBtn}
                  >
                    {loading ? 'Sending...' : 'Send Code'}
                  </button>
                  {error && (
                    <p className="text-xs text-error flex items-center gap-1.5">
                      <Info size={14} strokeWidth={2} /> {error}
                    </p>
                  )}
                </form>
              </>
            )}
            {forgotStep === 'otp' && (
              <>
                <p className="text-sm text-textLight mb-6">
                  A code was sent to <strong className="text-black font-medium">{email}</strong>. Enter it below.
                </p>
                <form onSubmit={handleForgotCheckOtp} className="space-y-4">
                  <div>
                    <label className={labelCls}>Verification Code</label>
                    <input
                      type="text"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      className={inputCls}
                      placeholder="6-digit code"
                      required
                      maxLength={6}
                      inputMode="numeric"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className={primaryBtn}
                  >
                    {loading ? 'Verifying...' : 'Verify Code'}
                  </button>
                  {error && (
                    <p className="text-xs text-error flex items-center gap-1.5">
                      <Info size={14} strokeWidth={2} /> {error}
                    </p>
                  )}
                </form>
              </>
            )}
            {forgotStep === 'reset' && (
              <>
                <p className="text-sm text-textLight mb-6">
                  Enter your new password for <strong className="text-black font-medium">{email}</strong>.
                </p>
                <form onSubmit={handleForgotReset} className="space-y-4">
                  <PasswordField
                    label="New Password"
                    value={newPassword}
                    onChange={setNewPassword}
                    placeholder="New password (8+ chars)"
                  />
                  <PasswordField
                    label="Confirm Password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    placeholder="Confirm new password"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className={primaryBtn}
                  >
                    {loading ? 'Resetting...' : 'Reset Password'}
                  </button>
                  {error && (
                    <p className="text-xs text-error flex items-center gap-1.5">
                      <Info size={14} strokeWidth={2} /> {error}
                    </p>
                  )}
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (step === 'success') {
    return (
      <div className="fixed inset-0 z-50" onClick={onDone}>
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm transition-opacity duration-300" />
        <div
          className={`
            w-[calc(100%-2rem)] max-w-lg md:w-[600px] md:h-[600px] md:max-w-[600px]
            absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2
            bg-background rounded-2xl border border-border shadow-2xl
           
          `}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-full px-6 pt-6 pb-2 flex items-center justify-between">
            {header}
            {closeBtn}
          </div>
          <div className="mx-auto mt-8 mb-6 flex flex-col items-center gap-3">
            <div className="w-16 h-16 rounded-full bg-success/10 flex items-center justify-center text-success">
              <CheckCircle2 size={30} strokeWidth={2.5} />
            </div>
            <h3 className="text-xl font-bold text-text">Account ready</h3>
            <p className="text-sm text-textLight text-center max-w-xs">
              Your ZeroSpend account is ready. You can now send and receive Naira straight to your bank account.
            </p>
          </div>
          <button onClick={onDone} className="w-full px-6 mb-6 flex items-center justify-center gap-2 ${primaryBtn.replace('w-full ', '')}">
            Continue to wallet <ArrowRight size={16} strokeWidth={2} />
          </button>
          {mobile && (
            <div className="w-full px-6 pb-10 text-center">
              <p className="text-xs text-textLight">
                Need help? <span className="text-primary font-medium underline">Contact support</span>
              </p>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50" onClick={onDone}>
      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm transition-opacity duration-300" />
      <div
        className={`
          w-[calc(100%-2rem)] max-w-lg md:w-[600px] md:h-[600px] md:max-w-[600px]
          absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2
          bg-background rounded-2xl border border-border shadow-2xl
         
        `}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-full px-6 pt-6 pb-2 flex items-center justify-between">
          {header}
          {closeBtn}
        </div>

        <div className="w-full px-6 pb-8 overflow-y-auto">
          {step === 'otp' ? (
            <>
              <h3 className="text-base font-semibold text-text mb-1">Verify Email</h3>
              <p className="text-sm text-textLight mb-6">
                A verification code was sent to{' '}
                <span className="font-medium text-text">{email}</span>. Enter it below to complete setup.
              </p>

              <form onSubmit={verify} className="space-y-4">
                <div>
                  <label className={labelCls}>Verification Code</label>
                  <input
                    type="text"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    className={inputCls}
                    placeholder="6-digit code"
                    required
                    maxLength={6}
                    inputMode="numeric"
                  />
                </div>
                <PasswordField
                  label="Set Password"
                  value={password}
                  onChange={setPassword}
                  placeholder="Create a password (8+ chars)"
                />
                <button type="submit" disabled={loading} className={primaryBtn}>
                  {loading ? (<Loader2 size={16} strokeWidth={2} />) : 'Verify & Continue'}
                </button>
                {error && (
                  <p className="text-xs text-error flex items-center gap-1.5">
                    <Info size={14} strokeWidth={2} /> {error}
                  </p>
                )}
              </form>

              <p className="text-xs text-textLight mt-6 text-center">
                Didn&apos;t receive a code?{' '}
                <button onClick={() => setStep('email')} className="text-primary font-medium underline">
                  Request again
                </button>
              </p>
            </>
          ) : (
            <>
              <h3 className="text-base font-semibold text-text mb-1">
                {mode === 'setup' ? 'Create ZeroSpend Account' : 'Log Into ZeroSpend'}
              </h3>
              <p className="text-sm text-textLight mb-6">
                {mode === 'setup'
                  ? 'Register a new ZeroSpend account. You can use any email.'
                  : 'Log into your existing ZeroSpend account.'}
              </p>

              <img
                src={safeImg}
                alt="Safe"
                className={`hidden md:block mx-auto mb-6 object-contain ${mode === 'setup' ? 'w-64 h-64' : 'w-40 h-40'}`}
              />

              <form onSubmit={submit} className="space-y-4">
                <div>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputCls}
                    placeholder="Email address"
                    required
                  />
                </div>
                {mode === 'login' && (
                  <PasswordField
                    label="Password"
                    value={password}
                    onChange={setPassword}
                    placeholder="Enter your password"
                  />
                )}
                <button type="submit" disabled={loading} className={primaryBtn}>
                  {loading ? (
                    <span className="flex items-center gap-2"><Loader2 size={16} strokeWidth={2} /> Please wait...</span>
                  ) : mode === 'setup' ? (
                    <span>Send Verification Code</span>
                  ) : (
                    <span>Log In</span>
                  )}
                </button>
                {error && (
                  <p className="text-xs text-error flex items-center gap-1.5">
                    <Info size={14} strokeWidth={2} /> {error}
                  </p>
                )}
              </form>

              <p className="text-sm text-textLight mt-6 text-center">
                {mode === 'setup' ? (
                  <>
                    Already have an account?{' '}
                    <button onClick={() => setMode('login')} className="text-primary font-medium underline">
                      Log in
                    </button>
                  </>
                ) : (
                  <>
                    New here?{' '}
                    <button onClick={() => setMode('setup')} className="text-primary font-medium underline">
                      Create account
                    </button>
                    <br />
                    <button onClick={() => setShowForgot(true)} className="text-red-600 font-medium underline text-xs">
                      Forgot password?
                    </button>
                  </>
                )}
              </p>
            </>
          )}
        </div>

        {mobile && (
          <div className="w-full px-6 pb-10 border-t border-border">
            <p className="text-xs text-textLight text-center">
              By continuing, you agree to our{' '}
              <span className="text-primary font-medium underline">Terms of Service</span>{' '}
              and{' '}
              <span className="text-primary font-medium underline">Privacy Policy</span>.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
