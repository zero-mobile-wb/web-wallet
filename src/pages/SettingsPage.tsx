import { useState, type ReactNode, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { usePrivy } from '@privy-io/react-auth'
import {
  User,
  Wallet,
  ShieldCheck,
  KeyRound,
  LogOut,
  BadgeCheck,
  Mail,
  Copy,
  Check,
  CheckCircle2,
  Palette,
  Bell,
  Sun,
  Moon,
  Monitor,
  AlertTriangle,
  Loader2,
  Send,
  Store,
} from 'lucide-react'
import { mapPrivyUser, usePrivyAuth } from '../lib/privy.tsx'
import { env } from '../lib/env'
import { useLayout } from '../lib/layout'
import { useAuth } from '../contexts/AuthContext'
import { zerospendApi } from '../services/zerospend'
import { merchantApi } from '../features/merchant/services/merchantApi'
import { MERCHANT_CATEGORIES, type MerchantCategory, type MerchantProfile } from '../features/merchant/types'

const ZS = env.zerospendUrl.replace(/\/$/, '')

const inputCls =
  'w-full px-3 py-2 rounded-lg border border-gray-200 text-sm text-black focus:outline-none focus:ring-2 focus:ring-black/10'

type Tab = 'account' | 'appearance' | 'notifications' | 'complete-kyc' | 'referral' | 'merchant'

function Badge({ tone, children }: { tone: 'green' | 'yellow' | 'gray'; children: ReactNode }) {
  const cls =
    tone === 'green'
      ? 'bg-green-50 text-green-700 border-green-100'
      : tone === 'yellow'
      ? 'bg-yellow-50 text-yellow-700 border-yellow-100'
      : 'bg-gray-100 text-gray-600 border-gray-100'
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium ${cls}`}>
      {children}
    </span>
  )
}

function Row({ icon, label, value, mono }: { icon: ReactNode; label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3 border-b border-gray-100 last:border-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="text-gray-400 shrink-0">{icon}</span>
        <span className="text-[11px] text-gray-500 uppercase tracking-wider shrink-0">{label}</span>
      </div>
      <div className={`text-sm text-black text-right truncate ${mono ? 'font-mono' : ''}`}>{value || '—'}</div>
    </div>
  )
}

function Card({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-white border border-gray-200 rounded-xl">
      <header className="flex items-center gap-2 px-5 py-3.5 border-b border-gray-100">
        <span className="text-gray-500">{icon}</span>
        <h3 className="text-sm font-semibold text-black">{title}</h3>
      </header>
      <div className="px-5 py-2">{children}</div>
    </section>
  )
}

function Toggle({ on, onChange }: { on: boolean; onChange: () => void }) {
  return (
    <button
      onClick={onChange}
      className={`w-10 h-6 rounded-full transition-colors relative shrink-0 ${on ? 'bg-green-700' : 'bg-gray-200'}`}
      aria-pressed={on}
    >
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  )
}

export default function SettingsPage() {
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const { account, token, isAuthenticated, fetchProfile, refetchProfile, logout } = useAuth()
  const { onOpenZerospendSetup } = useLayout()
  const { logout: privyLogout } = usePrivyAuth()
  const navigate = useNavigate()

  const [tab, setTab] = useState<Tab>('account')
  const [searchParams] = useSearchParams()
  const urlTab = searchParams.get('tab')

  useEffect(() => {
    if (urlTab && ['account', 'appearance', 'notifications', 'complete-kyc', 'referral', 'merchant'].includes(urlTab)) {
      setTab(urlTab as Tab)
    }
  }, [urlTab])

  const [pin, setPin] = useState('')
  const [otp, setOtp] = useState('')
  const [stage, setStage] = useState<'idle' | 'otp' | 'done'>('idle')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>('light')
  const [notif, setNotif] = useState({ transactions: true, email: true, product: false })

  // Migration state
  const [migrationStage, setMigrationStage] = useState<'idle' | 'kyc_form' | 'processing' | 'done'>('idle')
  const [migrationBusy, setMigrationBusy] = useState(false)
  const [bvn, setBvn] = useState('')
  const [dob, setDob] = useState('')
  const [phone, setPhone] = useState('')
  const [fullName, setFullName] = useState('')
  const [migrationMsg, setMigrationMsg] = useState<{ ok: boolean; text: string } | null>(null)

  // Referral state
  const [referralBusy, setReferralBusy] = useState(false)
  const [referralMsg, setReferralMsg] = useState<{ ok: boolean; text: string } | null>(null)

  // Merchant state
  const [merchantProfile, setMerchantProfile] = useState<MerchantProfile | null>(null)
  const [merchantLoading, setMerchantLoading] = useState(false)
  const [merchantBusy, setMerchantBusy] = useState(false)
  const [merchantMsg, setMerchantMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [merchantForm, setMerchantForm] = useState({
    businessName: '',
    category: 'other' as MerchantCategory,
    categoryOther: '',
    logoUrl: '',
    address: '',
  })

  useEffect(() => {
    if (tab !== 'merchant' || !token) return
    let cancelled = false
    setMerchantLoading(true)
    merchantApi.getProfile(token)
      .then((p) => {
        if (cancelled) return
        setMerchantProfile(p || null)
        if (p) {
          setMerchantForm({
            businessName: p.businessName || '',
            category: (p.category as MerchantCategory) || 'other',
            categoryOther: p.categoryOther || '',
            logoUrl: p.logoUrl || '',
            address: p.mapPin?.address || '',
          })
        }
      })
      .catch(() => { if (!cancelled) setMerchantProfile(null) })
      .finally(() => { if (!cancelled) setMerchantLoading(false) })
    return () => { cancelled = true }
  }, [tab, token])

  const saveMerchant = async () => {
    if (!token) return setMerchantMsg({ ok: false, text: 'Not authenticated.' })
    if (merchantForm.businessName.trim().length < 2) {
      return setMerchantMsg({ ok: false, text: 'Business name is required (min 2 chars).' })
    }
    if (merchantForm.category === 'other' && merchantForm.categoryOther.trim().length < 2) {
      return setMerchantMsg({ ok: false, text: 'Please specify your category.' })
    }
    setMerchantBusy(true); setMerchantMsg(null)
    try {
      const mapPin = merchantForm.address.trim()
        ? {
            lat: merchantProfile?.mapPin?.lat || 0,
            lng: merchantProfile?.mapPin?.lng || 0,
            address: merchantForm.address.trim(),
          }
        : null
      const res = await merchantApi.updateProfile(token, {
        businessName: merchantForm.businessName.trim(),
        category: merchantForm.category,
        categoryOther: merchantForm.category === 'other' ? merchantForm.categoryOther.trim() : undefined,
        logoUrl: merchantForm.logoUrl.trim(),
        mapPin: mapPin as any,
      })
      setMerchantProfile(res.merchant)
      try { await refetchProfile() } catch { /* best-effort */ }
      setMerchantMsg({ ok: true, text: 'Merchant details updated.' })
    } catch (e: any) {
      setMerchantMsg({ ok: false, text: e?.message || 'Failed to update merchant details.' })
    } finally {
      setMerchantBusy(false)
    }
  }

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(key)
      setTimeout(() => setCopied(null), 1500)
    } catch { /* ignore */ }
  }

  const startPin = async () => {
    if (!token) return setMsg({ ok: false, text: 'Not authenticated.' })
    if (!/^\d{4}$/.test(pin)) return setMsg({ ok: false, text: 'PIN must be 4 digits.' })
    setBusy(true); setMsg(null)
    try {
      await zerospendApi.startPinSetup(token, pin)
      setStage('otp')
      setMsg({ ok: true, text: 'Verification code sent to your email.' })
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || 'Failed to start PIN setup.' })
    } finally { setBusy(false) }
  }

  const confirmPin = async () => {
    if (!token) return
    setBusy(true); setMsg(null)
    try {
      await zerospendApi.confirmPinSetup(token, otp)
      await fetchProfile(token)
      setStage('done')
      setPin(''); setOtp('')
      setMsg({ ok: true, text: 'PIN updated successfully.' })
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || 'Invalid code.' })
    } finally { setBusy(false) }
  }

  const handleLogout = () => {
    privyLogout()
    logout()
    navigate('/login', { replace: true })
  }

  // ── VA Migration ──────────────────────────────────────────────
  const hasOldVA = account?.virtualAccount?.account_number && !account?.bitnobVirtualAccount?.account_number
  const hasBitnobVA = account?.bitnobVirtualAccount?.account_number

  const startKYC = () => {
    if (!fullName.trim() && account?.name) setFullName(account.name)
    setMigrationStage('kyc_form')
    setMigrationMsg(null)
  }

  const submitKYC = async () => {
    // Everything is validated BEFORE any API call — a failure after the VA is
    // created (e.g. missing PIN for migration) leaves a half-done state.
    if (!token || !isAuthenticated) {
      return setMigrationMsg({ ok: false, text: 'Set up your ZeroSpend account first, then complete KYC.' })
    }
    const cleanBvn = bvn.replace(/\D/g, '')
    if (!/^\d{11}$/.test(cleanBvn)) return setMigrationMsg({ ok: false, text: 'BVN must be exactly 11 digits.' })
    if (!dob) return setMigrationMsg({ ok: false, text: 'Date of birth is required.' })
    const dobDate = new Date(`${dob}T00:00:00`)
    if (Number.isNaN(dobDate.getTime())) return setMigrationMsg({ ok: false, text: 'Enter a valid date of birth.' })
    const age = Date.now() - dobDate.getTime()
    if (age < 18 * 365.25 * 24 * 60 * 60 * 1000) return setMigrationMsg({ ok: false, text: 'You must be at least 18 years old.' })
    const cleanPhone = phone.replace(/[\s-]/g, '')
    if (!/^(\+234|0)?[789][01]\d{8}$/.test(cleanPhone)) return setMigrationMsg({ ok: false, text: 'Enter a valid Nigerian phone number (e.g. 08123456789).' })
    if (!fullName.trim()) return setMigrationMsg({ ok: false, text: 'Full name is required — it must match your BVN record.' })
    // The VA-issuing account email — must match the authenticated record the
    // server heals, or Bitnob ends up with a customer under a different email.
    const email = account?.email || privyUser?.email
    if (!email) return setMigrationMsg({ ok: false, text: 'No account email found. Log out and back in, then retry.' })
    if (hasOldVA && !account?.twoFactor?.passkeySet) {
      if (!account?.twoFactor?.pinSet) {
        return setMigrationMsg({ ok: false, text: 'Set a 4-digit transaction PIN in the Account tab first — it confirms removing your old VA.' })
      }
      if (!/^\d{4}$/.test(pin.replace(/\D/g, ''))) {
        return setMigrationMsg({ ok: false, text: 'Enter your 4-digit PIN to confirm migration.' })
      }
    }

    setMigrationBusy(true); setMigrationMsg(null); setMigrationStage('processing')
    let vaCreated = false
    try {
      // 1. Create/heal the Bitnob customer with BVN + DOB
      const custRes = await fetch(`${ZS}/api/zerospend/auth/customer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          email,
          first_name: fullName.trim().split(' ')[0],
          last_name: fullName.trim().split(' ').slice(1).join(' ') || 'User',
          phone_number: cleanPhone,
          country: 'NGA',
          bvn: cleanBvn,
          date_of_birth: dob,
        }),
      })
      const custData = await custRes.json().catch(() => ({}))
      if (!custRes.ok) throw new Error(custData?.error || `Customer creation failed (${custRes.status})`)

      // 2. Generate Bitnob VA (server re-heals + verifies BVN/DOB first)
      const vaRes = await fetch(`${ZS}/api/zerospend/auth/va`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          bvn: cleanBvn,
          date_of_birth: dob,
          first_name: fullName.trim().split(' ')[0],
          last_name: fullName.trim().split(' ').slice(1).join(' ') || 'User',
        }),
      })
      const vaData = await vaRes.json().catch(() => ({}))
      if (!vaRes.ok) throw new Error(vaData?.error || `VA creation failed (${vaRes.status})`)
      vaCreated = true

      // 3. Mark old VA for deletion (migration) — requires 2FA.
      if (hasOldVA) {
        try {
          let twoFactorToken: string
          if (account?.twoFactor?.passkeySet) {
            twoFactorToken = (await zerospendApi.authorize2FA(token!, 'passkey')).twoFactorToken || ''
          } else {
            twoFactorToken = (await zerospendApi.authorize2FA(token!, 'pin', pin.replace(/\D/g, ''))).twoFactorToken || ''
          }
          await zerospendApi.migrateVa(token!, twoFactorToken, account?.virtualAccount?.account_number || '')
        } catch (e: any) {
          // VA exists already; don't claim total failure — refresh so the
          // Bitnob VA shows, and tell the user migration is pending.
          await refetchProfile()
          setMigrationStage('done')
          return setMigrationMsg({ ok: false, text: `Bitnob VA created, but confirming migration failed (${e?.message || 'try again'}). Your old VA is untouched.` })
        }
      }

      await refetchProfile()
      setMigrationStage('done')
      setMigrationMsg({ ok: true, text: 'Bitnob virtual account created and old VA migrated.' })
    } catch (e: any) {
      setMigrationStage('kyc_form')
      setMigrationMsg({ ok: false, text: vaCreated
        ? `Bitnob VA created, but something failed afterwards (${e?.message || 'please refresh'}).`
        : e?.message || 'KYC failed. Please try again.' })
      if (vaCreated) await refetchProfile()
    } finally {
      setMigrationBusy(false)
    }
  }

  const generateReferral = async () => {
    if (!token) return
    setReferralBusy(true); setReferralMsg(null)
    try {
      const res = await fetch(`${ZS}/api/zerospend/auth/referral/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || 'Failed to generate referral code')
      setReferralMsg({ ok: true, text: 'Referral code generated.' })
      await fetchProfile(token)
    } catch (e: any) {
      setReferralMsg({ ok: false, text: e?.message || 'Failed to generate referral code.' })
    } finally {
      setReferralBusy(false)
    }
  }

  const name = privyUser?.email?.split('@')[0] || 'User'
  const initial = name.charAt(0).toUpperCase()

  const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'account', label: 'Account', icon: <User size={15} /> },
    { id: 'merchant', label: 'Merchant', icon: <Store size={15} /> },
    { id: 'appearance', label: 'Appearance', icon: <Palette size={15} /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell size={15} /> },
    { id: 'complete-kyc', label: 'Complete KYC', icon: <Send size={15} /> },
    { id: 'referral', label: 'Referral', icon: <User size={15} /> },
  ]

  return (
    <main className="w-full px-6 py-6">
      <div className="w-full">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-black mb-1">Settings</h1>
          <p className="text-sm text-gray-500">Manage your accounts, identity and security</p>
        </div>

        {/* Banner */}
        <div className="bg-white border border-gray-200 rounded-2xl p-5 flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-gray-100 border border-gray-200 text-gray-600 flex items-center justify-center text-lg font-bold shrink-0">
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-black truncate">{name}</p>
            <p className="text-xs text-gray-500 truncate">{privyUser?.email || account?.email || '—'}</p>
          </div>
          <div className="hidden sm:flex items-center gap-2 shrink-0">
            <Badge tone="gray"><User size={12} /> Privy</Badge>
            {account?.bitnobVirtualAccount?.account_number ? (
              <Badge tone="green"><BadgeCheck size={12} /> KYC verified</Badge>
            ) : (
              <Badge tone="yellow">Complete KYC</Badge>
            )}
          </div>
        </div>

        {/* Master–detail */}
        <div className="mt-6 flex flex-col lg:flex-row gap-6 items-start">
          {/* Side navigation */}
          <nav className="w-full lg:w-56 shrink-0 flex lg:flex-col gap-1 overflow-x-auto bg-white border border-gray-200 rounded-xl p-1.5">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                  tab === t.id
                    ? 'bg-gray-100 text-black'
                    : 'text-gray-500 hover:bg-gray-50 hover:text-black'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </nav>

          {/* Panel */}
          <div className="flex-1 min-w-0 w-full space-y-6">
            {tab === 'account' && (
              <>
                <Card title="Accounts" icon={<Wallet size={16} />}>
                  <Row icon={<Mail size={15} />} label="Privy email" value={privyUser?.email} />
                  <Row
                    icon={<Wallet size={15} />}
                    label="Wallet"
                    mono
                    value={
                      privyUser?.walletAddress ? (
                        <button onClick={() => copy(privyUser!.walletAddress!, 'wallet')} className="inline-flex items-center gap-1.5 hover:text-gray-600" title="Copy">
                          <span className="truncate max-w-[160px]">{privyUser.walletAddress}</span>
                          {copied === 'wallet' ? <Check size={13} /> : <Copy size={13} />}
                        </button>
                      ) : undefined
                    }
                  />
                  <Row icon={<Mail size={15} />} label="ZeroSpend" value={account?.email} />
                  <Row icon={<Wallet size={15} />} label="NGN balance" value={account ? `₦${Number(account.balanceNGN || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}` : '—'} />
                  <Row icon={<Wallet size={15} />} label="Virtual account" mono value={account?.virtualAccount?.account_number} />
                </Card>

                <Card title="Security" icon={<ShieldCheck size={16} />}>
                  <div className="py-3 border-b border-gray-100">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <KeyRound size={15} className="text-gray-400" />
                        <span className="text-[11px] text-gray-500 uppercase tracking-wider">Transaction PIN</span>
                      </div>
                      {account?.twoFactor?.pinSet ? <Badge tone="green">Set</Badge> : <Badge tone="gray">Not set</Badge>}
                    </div>
                    {isAuthenticated && token ? (
                      stage === 'idle' ? (
                        <div className="max-w-[240px] mx-auto">
                          <input className={inputCls} value={pin} onChange={(e) => setPin(e.target.value)} placeholder="New 4-digit PIN" type="password" inputMode="numeric" />
                          <button onClick={startPin} disabled={busy} className="w-full mt-3 bg-green-800 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-green-900 disabled:opacity-60">
                            {busy ? 'Sending…' : 'Update PIN'}
                          </button>
                        </div>
                      ) : stage === 'otp' ? (
                        <div className="max-w-[240px] mx-auto">
                          <input className={inputCls} value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="6-digit code" inputMode="numeric" />
                          <button onClick={confirmPin} disabled={busy} className="w-full mt-3 bg-green-800 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-green-900 disabled:opacity-60">
                            {busy ? 'Confirming…' : 'Confirm'}
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm text-green-600 py-2">PIN updated.</p>
                      )
                    ) : (
                      <p className="text-xs text-gray-500 py-2">Set up ZeroSpend to manage your PIN.</p>
                    )}
                    {msg && <p className={`text-xs mt-2 ${msg.ok ? 'text-green-600' : 'text-red-600'}`}>{msg.text}</p>}
                  </div>
                  <div className="py-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <LogOut size={15} className="text-gray-400" />
                        <span className="text-[11px] text-gray-500 uppercase tracking-wider">Session</span>
                      </div>
                      <button onClick={handleLogout} className="text-xs font-medium border border-gray-200 rounded-lg px-3 py-1.5 hover:bg-gray-50 text-black">Log out</button>
                    </div>
                  </div>
                </Card>
              </>
            )}

            {tab === 'appearance' && (
              <Card title="Appearance" icon={<Palette size={16} />}>
                <p className="text-xs text-gray-500 py-3">Choose how Zero Wallet looks on this device.</p>
                <div className="grid grid-cols-3 gap-3 py-3">
                  {([
                    { id: 'light', label: 'Light', icon: <Sun size={18} /> },
                    { id: 'dark', label: 'Dark', icon: <Moon size={18} /> },
                    { id: 'system', label: 'System', icon: <Monitor size={18} /> },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => setTheme(opt.id)}
                      className={`rounded-xl border p-4 flex flex-col items-center gap-2 transition-all ${
                        theme === opt.id ? 'border-gray-400 bg-gray-100 text-black' : 'border-gray-200 text-gray-600 hover:border-gray-400'
                      }`}
                    >
                      {opt.icon}
                      <span className="text-xs font-medium">{opt.label}</span>
                    </button>
                  ))}
                </div>
              </Card>
            )}

            {tab === 'notifications' && (
              <Card title="Notifications" icon={<Bell size={16} />}>
                {([
                  { key: 'transactions', title: 'Transaction alerts', desc: 'Get notified about sends and receives' },
                  { key: 'email', title: 'Email updates', desc: 'Account and security emails' },
                  { key: 'product', title: 'Product news', desc: 'New features and announcements' },
                ] as const).map((n) => (
                  <div key={n.key} className="flex items-center justify-between gap-3 py-3 border-b border-gray-100 last:border-0">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-black">{n.title}</p>
                      <p className="text-xs text-gray-500">{n.desc}</p>
                    </div>
                    <Toggle on={notif[n.key]} onChange={() => setNotif((s) => ({ ...s, [n.key]: !s[n.key] }))} />
                  </div>
                ))}
              </Card>
            )}

            {tab === 'complete-kyc' && (
              <Card title="Virtual Account Migration" icon={<Send size={16} />}>
                {migrationStage === 'idle' && (
                  <>
                    <p className="text-sm text-gray-500 mb-4">
                      Move your NGN virtual account from Flutterwave to Bitnob. Bitnob handles deposit bookkeeping automatically — no manual transaction tracking needed.
                    </p>

                    {hasBitnobVA && (
                      <div className="bg-green-50 border border-green-100 rounded-xl p-4 mb-4">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 size={16} className="text-green-600" />
                          <span className="text-sm font-medium text-green-800">Migration complete</span>
                        </div>

                        <div className="flex items-center justify-between gap-4 text-sm mb-2">
                          <span className="text-gray-500">Account number</span>
                          <span className="font-medium text-black truncate">{account?.bitnobVirtualAccount?.account_number}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 text-sm">
                          <span className="text-gray-500">Bank</span>
                          <span className="font-medium text-black">{account?.bitnobVirtualAccount?.bank_name || 'Bitnob'}</span>
                        </div>
                      </div>
                    )}

                    {hasOldVA && (
                      <div className="bg-amber-50 border border-amber-100 rounded-xl p-4 mb-4">
                        <div className="flex items-center gap-2">
                          <AlertTriangle size={16} className="text-amber-600" />
                          <span className="text-sm font-medium text-amber-800">Migration required</span>
                        </div>
                        <p className="text-xs text-amber-600 mt-1">
                          Your old Flutterwave VA ({account?.virtualAccount?.account_number}) will be removed after migration.
                        </p>
                      </div>
                    )}

                    {!hasBitnobVA && isAuthenticated && token && (
                      <button
                        onClick={startKYC}
                        className="w-full py-3.5 rounded-xl border border-gray-200 bg-white text-black font-medium hover:bg-gray-50 flex items-center justify-center gap-2"
                      >
                        <Send size={16} />
                        {hasOldVA ? 'Complete KYC & Migrate VA' : 'Complete KYC & Create Bitnob VA'}
                      </button>
                    )}

                    {!isAuthenticated && (
                      <>
                        <p className="text-sm text-gray-500 mb-3">
                          Set up your ZeroSpend account first — your Bitnob virtual account is created under that account.
                        </p>
                        <button
                          onClick={onOpenZerospendSetup}
                          className="w-full py-3.5 rounded-xl bg-green-800 text-white font-medium hover:bg-green-900 flex items-center justify-center gap-2"
                        >
                          Set up ZeroSpend
                        </button>
                      </>
                    )}

                    {migrationMsg && (
                      <p className={`text-xs mt-3 ${migrationMsg.ok ? 'text-green-600' : 'text-red-600'}`}>
                        {migrationMsg.text}
                      </p>
                    )}
                  </>
                )}

                {migrationStage === 'kyc_form' && (
                  <div className="space-y-4">
                    <p className="text-sm font-semibold text-black mb-2">Identity Verification (KYC)</p>
                    <p className="text-xs text-gray-500 mb-4">
                      Required to create your Bitnob virtual account. Your full name and date of birth must
                      match your BVN record exactly, and you must be 18 or older — Bitnob verifies them as sent.
                    </p>

                    <div className="space-y-3">
                      <label className="text-[11px] text-gray-500 uppercase tracking-wider block mb-1">Full name</label>
                      <input
                        className={inputCls}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Joshua Sunday"
                      />

                      <label className="text-[11px] text-gray-500 uppercase tracking-wider block mb-1">BVN (11 digits)</label>
                      <input
                        className={inputCls}
                        value={bvn}
                        onChange={(e) => setBvn(e.target.value.replace(/\D/g, '').slice(0, 11))}
                        placeholder="22200000000"
                        inputMode="numeric"
                        maxLength={11}
                      />

                      <label className="text-[11px] text-gray-500 uppercase tracking-wider block mb-1">Date of birth</label>
                      <input
                        className={inputCls}
                        type="date"
                        max={new Date(Date.now() - 18 * 365.25 * 86400000).toISOString().slice(0, 10)}
                        value={dob}
                        onChange={(e) => setDob(e.target.value)}
                      />

                      <label className="text-[11px] text-gray-500 uppercase tracking-wider block mb-1">Phone number</label>
                      <input
                        className={inputCls}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, '').slice(0, 14))}
                        placeholder="08123456789"
                        inputMode="tel"
                      />

                      {hasOldVA && !account?.twoFactor?.passkeySet && (
                        <>
                          <label className="text-[11px] text-gray-500 uppercase tracking-wider block mb-1">4-digit PIN (to confirm migration)</label>
                          <input
                            className={inputCls}
                            value={pin}
                            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="••••"
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                          />
                        </>
                      )}
                    </div>

                    {migrationMsg && (
                      <p className={`text-sm rounded-lg px-3 py-2 ${migrationMsg.ok ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                        {migrationMsg.text}
                      </p>
                    )}

                    <button
                      onClick={submitKYC}
                      disabled={migrationBusy}
                      className="w-full py-3.5 rounded-xl bg-green-800 text-white font-medium hover:bg-green-900 disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      {migrationBusy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                      {migrationBusy ? 'Processing…' : hasOldVA ? 'Complete KYC & Migrate VA' : 'Complete KYC & Create VA'}
                    </button>

                    <button
                      onClick={() => setMigrationStage('idle')}
                      className="w-full py-3.5 rounded-xl border border-gray-200 bg-white text-gray-600 font-medium hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {migrationStage === 'processing' && (
                  <div className="text-center py-8">
                    <Loader2 size={32} className="mx-auto animate-spin text-green-600 mb-3" />
                    <p className="text-sm text-gray-600">Creating Bitnob customer and VA…</p>
                  </div>
                )}

                {migrationStage === 'done' && (
                  <div className="py-6 text-center">
                    <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-green-50">
                      <CheckCircle2 size={28} className="text-green-600" />
                    </span>
                    <h4 className="text-base font-semibold text-black">KYC complete</h4>
                    <p className="mt-1 text-sm text-gray-500">Your Bitnob virtual account is active.</p>
                    {migrationMsg && !migrationMsg.ok && (
                      <p className="mx-auto mt-4 max-w-sm rounded-lg bg-amber-50 px-3 py-2 text-left text-sm text-amber-700">
                        {migrationMsg.text}
                      </p>
                    )}
                    {account?.bitnobVirtualAccount?.account_number && (
                      <div className="mx-auto mt-5 max-w-sm rounded-xl bg-gray-50 px-4 py-3 text-left">
                        <p className="text-[10px] uppercase tracking-wider text-gray-400">Virtual account number</p>
                        <p className="mt-0.5 font-mono text-base font-semibold text-black">{account.bitnobVirtualAccount.account_number}</p>
                        <p className="mt-0.5 text-xs text-gray-500">
                          {account.bitnobVirtualAccount.bank_name || 'Bitnob'} · receive Naira deposits anytime
                        </p>
                      </div>
                    )}
                    <button
                      onClick={async () => { setMigrationStage('idle'); await fetchProfile(token!) }}
                      className="mx-auto mt-6 block w-full max-w-sm rounded-xl bg-black py-3 text-sm font-medium text-white hover:bg-gray-800"
                    >
                      Done
                    </button>
                  </div>
                )}
              </Card>
            )}

            {tab === 'referral' && (
              <Card title="Referral Program" icon={<User size={16} />}>
                <p className="text-sm text-gray-500 mb-4">
                  Share your referral code with friends. When they sign up using your code, you earn a referral.
                </p>

                {account?.referralCode ? (
                  <div className="space-y-4">
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <p className="text-[10px] text-gray-400 uppercase tracking-wider mb-1">Your referral code</p>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-black font-semibold truncate">{account.referralCode}</span>
                        <button
                          onClick={() => copy(account.referralCode || '', 'referral')}
                          className="text-xs font-medium text-green-700 hover:text-green-600"
                          title="Copy"
                        >
                          {copied === 'referral' ? <Check size={12} /> : <Copy size={12} />}
                        </button>
                      </div>
                      <p className="text-xs text-gray-500 mt-2">
                        Total referrals: <span className="font-medium text-black">{account.referralCount || 0}</span>
                      </p>
                    </div>
                    {referralMsg && (
                      <p className={`text-xs mt-2 ${referralMsg.ok ? 'text-green-600' : 'text-red-600'}`}>
                        {referralMsg.text}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm text-gray-500">
                      You don't have a referral code yet. Generate one to start referring friends.
                    </p>
                    <button
                      onClick={generateReferral}
                      disabled={referralBusy}
                      className="w-full py-3.5 rounded-xl bg-green-800 text-white font-medium hover:bg-green-900 disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      {referralBusy ? <Loader2 size={16} className="animate-spin" /> : <User size={16} />}
                      {referralBusy ? 'Generating…' : 'Generate Referral Code'}
                    </button>
                    {referralMsg && (
                      <p className={`text-xs mt-2 ${referralMsg.ok ? 'text-green-600' : 'text-red-600'}`}>
                        {referralMsg.text}
                      </p>
                    )}
                  </div>
                )}
              </Card>
            )}
            {tab === 'merchant' && (
              <Card title="Merchant profile" icon={<Store size={16} />}>
                {merchantLoading ? (
                  <div className="flex items-center gap-2 py-8 text-sm text-gray-500">
                    <Loader2 size={16} className="animate-spin" /> Loading merchant profile…
                  </div>
                ) : !merchantProfile ? (
                  <div className="py-4 space-y-3">
                    <p className="text-sm text-gray-500">
                      You don’t have a merchant profile yet. Create one to start accepting USDC payments on Solana.
                    </p>
                    <button
                      onClick={() => navigate('/merchant/onboarding')}
                      className="w-full py-3 rounded-xl bg-green-800 text-white font-medium hover:bg-green-900"
                    >
                      Become a Merchant
                    </button>
                  </div>
                ) : (
                  <div className="py-3 space-y-4">
                    <div>
                      <label className="block text-[11px] text-gray-500 uppercase tracking-wider mb-1">Business name</label>
                      <input
                        className={inputCls}
                        value={merchantForm.businessName}
                        onChange={(e) => setMerchantForm((f) => ({ ...f, businessName: e.target.value }))}
                        placeholder="Your business name"
                        maxLength={100}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-500 uppercase tracking-wider mb-1">Category</label>
                      <select
                        className={inputCls}
                        value={merchantForm.category}
                        onChange={(e) => setMerchantForm((f) => ({ ...f, category: e.target.value as MerchantCategory }))}
                      >
                        {MERCHANT_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>
                    </div>
                    {merchantForm.category === 'other' && (
                      <div>
                        <label className="block text-[11px] text-gray-500 uppercase tracking-wider mb-1">Specify category</label>
                        <input
                          className={inputCls}
                          value={merchantForm.categoryOther}
                          onChange={(e) => setMerchantForm((f) => ({ ...f, categoryOther: e.target.value }))}
                          placeholder="e.g. Pet supplies"
                          maxLength={50}
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-[11px] text-gray-500 uppercase tracking-wider mb-1">Logo URL</label>
                      <input
                        className={inputCls}
                        value={merchantForm.logoUrl}
                        onChange={(e) => setMerchantForm((f) => ({ ...f, logoUrl: e.target.value }))}
                        placeholder="https://example.com/logo.png"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-500 uppercase tracking-wider mb-1">Business address</label>
                      <input
                        className={inputCls}
                        value={merchantForm.address}
                        onChange={(e) => setMerchantForm((f) => ({ ...f, address: e.target.value }))}
                        placeholder="e.g. 12 Allen Avenue, Ikeja"
                      />
                    </div>
                    {merchantMsg && (
                      <p className={`text-xs ${merchantMsg.ok ? 'text-green-600' : 'text-red-600'}`}>
                        {merchantMsg.text}
                      </p>
                    )}
                    <div className="flex flex-col sm:flex-row gap-3 pt-1">
                      <button
                        onClick={saveMerchant}
                        disabled={merchantBusy}
                        className="flex-1 py-3 rounded-xl bg-green-800 text-white font-medium hover:bg-green-900 disabled:opacity-60 flex items-center justify-center gap-2"
                      >
                        {merchantBusy ? <Loader2 size={16} className="animate-spin" /> : null}
                        {merchantBusy ? 'Saving…' : 'Save changes'}
                      </button>
                      <button
                        onClick={() => navigate('/merchant/dashboard')}
                        className="flex-1 py-3 rounded-xl border border-gray-200 bg-white text-black font-medium hover:bg-gray-50"
                      >
                        Merchant dashboard
                      </button>
                    </div>
                  </div>
                )}
              </Card>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
