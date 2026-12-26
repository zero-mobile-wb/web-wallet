import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { Connection, PublicKey, Transaction, SystemProgram } from '@solana/web3.js'
import { mapPrivyUser, isSolanaAddress, usePrivyChains } from '../lib/privy.tsx'
import { useAuth } from '../contexts/AuthContext'
import { zerospendApi } from '../services/zerospend'
import { solanaApi } from '../services/solana'
import { env } from '../lib/env'
import { ATA_RENT_LAMPORTS, buildSplTransferInstructions, countMissingDestinationAtas, type SplTransfer } from '../lib/solanaTransfers'
import { sendGaslessTransfers } from '../lib/kora'
import { Plus, Send, ArrowUpCircle, ArrowDownCircle, CreditCard, RefreshCw, Phone, ChevronDown } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'

const RPC = env.rpcFastUrl
const ONRAMP_FEE_RATE = 0.01
const OFFRAMP_FEE_RATE = 0.01
const MIN_ONRAMP_NGN = 1500
const BASE_TX_FEE_LAMPORTS = 5000

const LOGO: Record<string, string> = {
  USDC: 'https://assets.coingecko.com/coins/images/6319/large/USD_Coin_icon.png',
  USDT: 'https://assets.coingecko.com/coins/images/325/large/Tether.png',
  NGN: '',
  SOL: '',
}

type Action =
  | 'send-token'
  | 'onramp'
  | 'offramp'
  | 'send-naira'
  | 'receive'
  | 'airtime'
type StepStatus = 'pending' | 'active' | 'loading' | 'done' | 'error'
type TokenOpt = { mint: string; symbol: string; amount: number; decimals: number }
type Deposit = {
  account_number?: string
  account_name?: string
  bank_code?: string
  bank_name?: string
  address?: string
  reference?: string
  feeUsdc?: number
  treasuryAddress?: string
  depositAmount?: number
  totalUsdc?: number
}

const ACTIONS: { id: Action; label: string; icon: React.ReactNode }[] = [
  { id: 'send-token', label: 'Send Token', icon: <Send size={24} strokeWidth={2} stroke="currentColor" /> },
  { id: 'onramp', label: 'Onramp', icon: <ArrowUpCircle size={24} strokeWidth={2} stroke="currentColor" /> },
  { id: 'offramp', label: 'Offramp', icon: <ArrowDownCircle size={24} strokeWidth={2} stroke="currentColor" /> },
  { id: 'send-naira', label: 'Send Naira', icon: <CreditCard size={24} strokeWidth={2} stroke="currentColor" /> },
  { id: 'receive', label: 'Receive USDC', icon: <RefreshCw size={24} strokeWidth={2} stroke="currentColor" /> },
  { id: 'airtime', label: 'Bill Payment', icon: <Phone size={24} strokeWidth={2} stroke="currentColor" /> },
]

const FLOWS: Record<Action, { key: string; title: string }[]> = {
  'send-naira': [
    { key: 'details', title: 'Enter amount & bank' },
    { key: 'review', title: 'Review destination' },
    { key: 'authorize', title: 'Authorize with PIN' },
    { key: 'send', title: 'Send Naira' },
    { key: 'done', title: 'Complete' },
  ],
  onramp: [
    { key: 'quote', title: 'Get quote' },
    { key: 'wallet', title: 'Receiving wallet' },
    { key: 'create', title: 'Create order' },
    { key: 'send', title: 'Pay from balance' },
    { key: 'fee', title: 'Finalize' },
    { key: 'done', title: 'Complete' },
  ],
  offramp: [
    { key: 'quote', title: 'Get quote' },
    { key: 'account', title: 'Bank account' },
    { key: 'create', title: 'Deposit address' },
    { key: 'send', title: 'Pay from wallet' },
    { key: 'verify', title: 'Verifying' },
    { key: 'done', title: 'Complete' },
  ],
  receive: [{ key: 'open', title: 'Open receive' }],
  airtime: [
    { key: 'quote', title: 'Enter details' },
    { key: 'confirm', title: 'Authorize with PIN' },
    { key: 'pay', title: 'Pay with wallet' },
    { key: 'verify', title: 'Verify delivery' },
    { key: 'done', title: 'Complete' },
  ],
  'send-token': [
    { key: 'prepare', title: 'Prepare transaction' },
    { key: 'review', title: 'Review recipient' },
    { key: 'sign', title: 'Sign with wallet' },
    { key: 'broadcast', title: 'Broadcast' },
    { key: 'confirm', title: 'Confirm' },
  ],
}

const inputCls =
  'w-full px-3 py-2 rounded-lg border border-gray-200 text-sm text-black focus:outline-none focus:ring-2 focus:ring-black/10'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="block mb-3">
      <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  )
}

function Spinner() {
  return <div className="w-4 h-4 rounded-full border-2 border-gray-300 border-t-black animate-spin" />
}

function Check() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
    </svg>
  )
}

function TokenLogo({ symbol, size = 16 }: { symbol: string; size?: number }) {
  const src = LOGO[symbol]
  if (!src) return null
  return <img src={src} alt={symbol} style={{ width: size, height: size }} className="rounded-full inline-block align-middle" />
}

export default function WalletPage() {
  const { user: realPrivyUser } = usePrivy()
  const { signSolanaTransaction } = usePrivyChains()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const { account, token, isAuthenticated, fetchProfile } = useAuth()
  const privyAddress = privyUser?.walletAddress || ''
  // Never query/sign with a non-Solana (e.g. stale EVM) address.
  const address = isSolanaAddress(privyAddress)
    ? privyAddress
    : isSolanaAddress(account?.walletAddress)
      ? account!.walletAddress!
      : ''

  const [active, setActive] = useState<Action>('offramp')
  const [menuOpen, setMenuOpen] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)
  const [statuses, setStatuses] = useState<StepStatus[]>([])
  const [summaries, setSummaries] = useState<Record<number, ReactNode>>({})
  const [tokens, setTokens] = useState<TokenOpt[]>([])
  const navigate = useNavigate()
  const [sol, setSol] = useState(0)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), 5000)
    return () => clearTimeout(t)
  }, [msg])
  const [deposit, setDeposit] = useState<Deposit>({})
  const [twoFactorToken, setTwoFactorToken] = useState('')

  // form state
  const [ngnAmount, setNgnAmount] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [bankCode, setBankCode] = useState('')
  const [bankSearch, setBankSearch] = useState('')
  const [bankModalOpen, setBankModalOpen] = useState(false)
  const [, setNarration] = useState('')
  const [pin, setPin] = useState('')
  const [tradeAmount, setTradeAmount] = useState('')
  const [asset, setAsset] = useState<'USDC' | 'USDT'>('USDC')
  const [assetMenuOpen, setAssetMenuOpen] = useState(false)
  const [rate, setRate] = useState<number | null>(null)
  const [rateLoading, setRateLoading] = useState(false)
  const [sendMint, setSendMint] = useState('')
  const [recipient, setRecipient] = useState('')
  const [sendAmount, setSendAmount] = useState('')
  const [editing, setEditing] = useState(false)
  const [receiveAddress, setReceiveAddress] = useState('')
  const [banks, setBanks] = useState<{ name: string; code: string }[]>([])
  const [bankName, setBankName] = useState('')
  const [accountName, setAccountName] = useState('')
  const [resolving, setResolving] = useState(false)
  const [onrampOrderStatus, setOnrampOrderStatus] = useState('')
  const [onrampUsdcReady, setOnrampUsdcReady] = useState(false)
  const [feeDueKey, setFeeDueKey] = useState(0)
  const [unpaidOnrampFees, setUnpaidOnrampFees] = useState<Array<{ reference: string; feeUsdc: number; treasuryAddress: string }>>([])

  const estimateTradeFeeUsdc = (kind: 'onramp' | 'offramp', amount: string | number) => {
    const n = Number(amount) || 0
    if (n <= 0) return 0
    if (kind === 'onramp') {
      if (!rate || rate <= 0) return 0
      return Math.round((n / rate) * ONRAMP_FEE_RATE * 1e6) / 1e6
    }
    return Math.round(n * OFFRAMP_FEE_RATE * 1e6) / 1e6
  }

  const resetFlow = useCallback((a: Action) => {
    setActive(a)
    setStepIndex(0)
    setStatuses(FLOWS[a].map((_, i) => (i === 0 ? 'active' : 'pending')))
    setSummaries({})
    setMsg(null)
    setRate(null)
    setDeposit({})
    setTradeAmount('')
    setAssetMenuOpen(false)
    setOnrampOrderStatus('')
    setOnrampUsdcReady(false)
    setTwoFactorToken('')
    setPin('')
    setEditing(false)
    setReceiveAddress('')
    // Offramp defaults to the user's own Bitnob VA (editable to another).
    if (a === 'offramp') {
      const va = account?.bitnobVirtualAccount
      setAccountNumber(va?.account_number || '')
      setBankCode(va?.bank_code || '')
      setBankName(va?.bank_name || '')
      setAccountName(va?.bank_name || '')
    } else {
      setAccountNumber('')
      setBankCode('')
      setBankName('')
      setAccountName('')
    }
    // Receive actions navigate to the Receive page instead of the flow system.
    if (a === 'receive') {
      navigate('/receive')
    }
    if (a === 'airtime') {
      navigate('/bills')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.bitnobVirtualAccount?.account_number])

  const [searchParams] = useSearchParams()

  useEffect(() => {
    const action = (searchParams.get('action') || '') as Action
    if (action && FLOWS[action]) {
      resetFlow(action)
    }
  }, [searchParams, resetFlow])

  // While the user is on the onramp fee step, poll the order so they see
  // USDC arrive without having to keep clicking "Check status".
  useEffect(() => {
    const reference = deposit.reference
    if (active !== 'onramp' || stepIndex !== 4 || !reference) return
    let cancelled = false
    let timer: number | undefined
    const check = async () => {
      let st = 'pending'
      try {
        const s: any = await zerospendApi.orderStatus(reference)
        if (cancelled) return
        st = String(s?.status || 'pending').toLowerCase()
        setOnrampOrderStatus(st)
        if (s?.treasuryStatus === 'received') {
          setOnrampUsdcReady(true)
          setFeeDueKey((k) => k + 1)
        }
      } catch { /* keep polling */ }
      if (st === 'successful') { setOnrampUsdcReady(true); return }
      if (st === 'failed') return
      // Flipeet may still report PROCESSING after the USDC has landed, so
      // also check whether the wallet actually holds the fee amount now.
      if (privyAddress) {
        try {
          const fee = Number(deposit.feeUsdc || 0)
          if (fee > 0) {
            const c = new Connection(RPC, 'confirmed')
            const accs = await c.getParsedTokenAccountsByOwner(new PublicKey(privyAddress), { mint: new PublicKey(env.solanaUsdcMint) })
            if (cancelled) return
            let bal = 0
            for (const a of accs.value || []) {
              bal += Number((a.account.data as any)?.parsed?.info?.tokenAmount?.uiAmount || 0)
            }
            if (bal + 1e-9 >= fee) setOnrampUsdcReady(true)
          }
        } catch { /* best-effort */ }
      }
      if (!cancelled) timer = window.setTimeout(check, 5000)
    }
    check()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [active, stepIndex, deposit.reference, deposit.feeUsdc, privyAddress])

  // Surface any onramp whose USDC has arrived but whose 1% treasury fee is unpaid.
  useEffect(() => {
    if (!token) { setUnpaidOnrampFees([]); return }
    let cancelled = false
    ;(async () => {
      try {
        const txs = await zerospendApi.transactions(token, 30)
        if (cancelled) return
        const due = (txs || [])
          .filter((t: any) =>
            t.kind === 'onramp' &&
            (String(t.status).toLowerCase() === 'successful' || /process|complet/i.test(String(t.rawStatus || '')) || /process/i.test(String(t.status))) &&
            t.details?.treasuryStatus !== 'received' &&
            Number(t.details?.feeUsdc) > 0 &&
            t.details?.treasuryAddress
          )
          .map((t: any) => ({
            reference: t.reference,
            feeUsdc: Number(t.details.feeUsdc),
            treasuryAddress: String(t.details.treasuryAddress),
          }))
        setUnpaidOnrampFees(due)
      } catch { /* best-effort */ }
    })()
    return () => { cancelled = true }
  }, [token, feeDueKey])

  const flow = FLOWS[active]
  const isTrade = active === 'onramp' || active === 'offramp'
  const onQuoteStep = isTrade && stepIndex === 0

  useEffect(() => {
    let mounted = true
    ;(async () => {
      if (!address) return
      const [solBal, all] = await Promise.all([
        solanaApi.getSolBalance(address),
        solanaApi.getAllTokenBalances(address),
      ])
      if (!mounted) return
      setSol(solBal)
      setTokens(all.map((t) => ({ mint: t.mint, symbol: t.symbol, amount: t.amount, decimals: t.decimals })))
    })()
    return () => {
      mounted = false
    }
  }, [address])

  const setStatus = (i: number, s: StepStatus) =>
    setStatuses((prev) => prev.map((p, idx) => (idx === i ? s : p)))
  const goTo = (i: number) => {
    setStepIndex(i)
    setEditing(false)
    setStatuses((prev) =>
      prev.map((p, idx) => (idx === i ? 'active' : idx < i && p === 'active' ? 'done' : p))
    )
  }
  const finishFlow = () => {
    setStepIndex(5)
    const last = FLOWS[active].length - 1
    setStatuses((prev) =>
      prev.map((p, idx) => (idx === last ? 'done' : p === 'active' ? 'done' : p))
    )
    setEditing(false)
  }

  // Load Nigerian banks + resolve account name for Send Naira
  useEffect(() => {
    let mounted = true
    zerospendApi.banks().then((list) => {
      if (!mounted) return
      // The bank list can contain the same code twice (React key warning);
      // dedupe by code+name, keeping the first occurrence.
      const seen = new Set<string>()
      setBanks(
        list
          .map((b: any) => ({ name: b.name, code: b.code }))
          .filter((b: { name: string; code: string }) => {
            const k = `${b.code}:${b.name}`
            if (seen.has(k)) return false
            seen.add(k)
            return true
          })
      )
    }).catch(() => {})
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (active !== 'send-naira' && active !== 'offramp') return
    if (!/^\d{10}$/.test(accountNumber) || !bankCode) {
      setAccountName('')
      return
    }
    let cancelled = false
    setResolving(true)
    const t = setTimeout(async () => {
      try {
        const r: any = await zerospendApi.resolveAccount(accountNumber, bankCode)
        if (!cancelled) setAccountName(r?.accountName || r?.account_name || '')
      } catch {
        // Flutterwave lookup failed — try Bitnob (used for payouts).
        try {
          const r: any = await zerospendApi.lookupAccount(accountNumber, bankCode, token || '')
          if (!cancelled) setAccountName(r?.accountName || r?.account_name || '')
        } catch {
          if (!cancelled) setAccountName('')
        }
      } finally {
        if (!cancelled) setResolving(false)
      }
    }, 500)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [active, accountNumber, bankCode, token])

  // ── Auto quote (debounced) as the amount changes ─────────────
  useEffect(() => {
    if (!onQuoteStep) return
    const amt = Number(tradeAmount)
    if (!amt || amt <= 0) {
      setRate(null)
      return
    }
    let cancelled = false
    setRateLoading(true)
    const t = setTimeout(async () => {
      const body = { asset: asset.toLowerCase(), network: 'solana', currency: 'NGN', country: 'NG' }
      try {
        const r: any = active === 'onramp' ? await zerospendApi.onrampRate(body) : await zerospendApi.offrampRate(body)
        if (cancelled) return
        const nextRate = r?.data?.data?.rate ?? r?.data?.rate ?? r?.rate
        setRate(nextRate ? Number(nextRate) : null)
        if (nextRate) {
          setStatus(0, 'done')
          const est = active === 'onramp' ? (amt / Number(nextRate)).toFixed(2) : (amt * Number(nextRate)).toFixed(2)
          setSummaries((s) => ({
            ...s,
            0: (
              <span className="inline-flex items-center gap-1">
                {active === 'onramp' ? `₦${amt.toLocaleString()}` : <><TokenLogo symbol={asset} /> {amt} {asset}</>}
                <span className="text-gray-400">→</span>
                {active === 'onramp' ? <><TokenLogo symbol={asset} /> {est} {asset}</> : `₦${Number(est).toLocaleString()}`}
              </span>
            ),
          }))
        }
      } catch (e: any) {
        if (cancelled) return
        setRate(null)
        setStatus(0, 'active')
        setMsg({ ok: false, text: e?.message === 'Too Many Requests' ? 'Rate limited — adjust the amount to retry.' : 'Could not fetch rate.' })
      } finally {
        if (!cancelled) setRateLoading(false)
      }
    }, 600)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onQuoteStep, tradeAmount, asset, active])

  const quoteEstimate = (): string => {
    if (!rate || !Number(tradeAmount)) return '—'
    return active === 'onramp' ? (Number(tradeAmount) / rate).toFixed(2) : (Number(tradeAmount) * rate).toFixed(2)
  }

  // ── Send Naira ───────────────────────────────────────────────
  const submitSendNaira = async () => {
    if (!token || !isAuthenticated) return setMsg({ ok: false, text: 'Set up ZeroSpend first.' })
    setBusy(true); setMsg(null)
    try {
      setStatus(2, 'loading')
      const { twoFactorToken: tf } = await zerospendApi.authorize2FA(token, 'pin', pin)
      setStatus(2, 'done')
      setStatus(3, 'loading')
      await zerospendApi.vaWithdraw(token, tf, {
        amount: Number(ngnAmount), accountNumber, bankCode, beneficiaryName: accountName || 'Beneficiary',
      })
      setStatus(3, 'done')
      setSummaries((s) => ({ ...s, 3: <span>Sent ₦{Number(ngnAmount).toLocaleString()}</span> }))
      setStatus(4, 'done'); setStepIndex(4)
      setMsg({ ok: true, text: `Sent ₦${Number(ngnAmount).toLocaleString()} — done` })
      window.dispatchEvent(new Event('zs:balance-refresh'))
      setNgnAmount(''); setAccountNumber(''); setBankCode(''); setNarration(''); setPin('')
    } catch (e: any) {
      setStatus(3, 'error'); setMsg({ ok: false, text: e?.message || 'Transfer failed' })
    } finally { setBusy(false) }
  }

  // ── Onramp ───────────────────────────────────────────────────
  const createOnramp = async () => {
    if (!token || !isAuthenticated) return setMsg({ ok: false, text: 'Set up ZeroSpend first.' })
    const destWallet = receiveAddress || privyAddress
    if (!destWallet) return setMsg({ ok: false, text: 'No Privy Solana wallet connected.' })
    if (Number(tradeAmount) < 1500) return setMsg({ ok: false, text: 'Minimum onramp amount is ₦1,500' })
    setBusy(true); setMsg(null); setStatus(2, 'loading')
    try {
      const { twoFactorToken: tf } = await zerospendApi.authorize2FA(token, 'pin', pin)
      setTwoFactorToken(tf)
      const res: any = await zerospendApi.onrampInitialize(token, tf, {
        amount: Number(tradeAmount), asset: asset.toLowerCase(), network: 'solana', currency: 'NGN', country: 'NG',
        beneficiary: { wallet_address: destWallet },
      })
      const d = res?.data?.data?.deposit ?? res?.deposit ?? {}
      const ref = res?.data?.data?.reference ?? res?.reference ?? ''
      const feeUsdc = Number(res?.feeUsdc ?? res?.data?.feeUsdc ?? res?.zeroSpendFee?.amount ?? 0)
      const treasuryAddress = res?.treasury?.address ?? res?.data?.treasury?.address ?? ''
      const usdcAmount = Number(res?.usdcAmount ?? res?.data?.usdcAmount ?? res?.zeroSpendFee?.tradeAmount ?? 0)
      setDeposit({
        account_number: d.account_number,
        account_name: d.account_name,
        bank_code: d.bank_code,
        bank_name: d.bank_name,
        reference: ref,
        feeUsdc,
        treasuryAddress,
        totalUsdc: usdcAmount,
      })
      setStatus(2, 'done')
      setSummaries((s) => ({ ...s, 2: <span>{d.bank_name || 'Flipeet'} · {d.account_number || '—'}</span> }))
      setPin('')
      goTo(3)
    } catch (e: any) {
      setStatus(2, 'error'); setMsg({ ok: false, text: e?.message || 'Could not create order' })
    } finally { setBusy(false) }
  }

  const payFromBalance = async () => {
    if (!token || !isAuthenticated) return setMsg({ ok: false, text: 'Set up ZeroSpend first.' })
    if (!deposit.account_number || !deposit.bank_code) {
      return setMsg({ ok: false, text: 'Missing Flipeet deposit account. Create the order again.' })
    }
    setBusy(true); setMsg(null); setStatus(3, 'loading')
    try {
      const tf = twoFactorToken || (await zerospendApi.authorize2FA(token, 'pin', pin)).twoFactorToken
      // Fund Flipeet from the user's Bitnob virtual account balance.
      await zerospendApi.vaWithdraw(token, tf, {
        amount: Number(tradeAmount),
        bankCode: deposit.bank_code,
        accountNumber: deposit.account_number,
        beneficiaryName: deposit.account_name || 'Flipeet',
        paymentReason: deposit.reference || 'ZeroSpend onramp',
      })
      try { await fetchProfile(token) } catch { /* refresh is best-effort */ }
      setStatus(3, 'done')
      setSummaries((s) => ({ ...s, 3: <span>Paid ₦{Number(tradeAmount).toLocaleString()}</span> }))
      goTo(4)
      setMsg({ ok: true, text: 'Payment sent. Once the USDC arrives, finalize the order.' })
    } catch (e: any) {
      setStatus(3, 'error'); setMsg({ ok: false, text: e?.message || 'Payment failed' })
    } finally { setBusy(false) }
  }

  const payLater = () => {
    finishFlow()
    setMsg({ ok: true, text: 'You can finalize your onramp from the banner once your USDC arrives.' })
  }

  const resumeOnrampFee = (fee: { reference: string; feeUsdc: number; treasuryAddress: string }) => {
    setActive('onramp')
    setStepIndex(4)
    setStatuses(FLOWS.onramp.map((_, i) => (i < 4 ? 'done' : i === 4 ? 'active' : 'pending')))
    setSummaries({})
    setDeposit({ reference: fee.reference, feeUsdc: fee.feeUsdc, treasuryAddress: fee.treasuryAddress })
    setTradeAmount('')
    setOnrampOrderStatus('successful')
    setOnrampUsdcReady(true)
    setMsg(null)
  }

  const payOnrampFee = async () => {
    if (!privyAddress) return setMsg({ ok: false, text: 'No Privy Solana wallet connected.' })
    if (!deposit.reference) return setMsg({ ok: false, text: 'Missing order reference.' })
    const feeUsdc = Number(deposit.feeUsdc ?? estimateTradeFeeUsdc('onramp', tradeAmount))
    const treasuryAddress = deposit.treasuryAddress
    if (!treasuryAddress || !(feeUsdc > 0)) return setMsg({ ok: false, text: 'No treasury fee for this order.' })
    setBusy(true); setMsg(null)
    try {
      const connection = new Connection(RPC, 'confirmed')
      const owner = new PublicKey(privyAddress)
      const usdcMint = new PublicKey(env.solanaUsdcMint)

      let statusInfo: any = null
      try { statusInfo = await zerospendApi.orderStatus(deposit.reference) } catch { /* best-effort */ }
      const orderStatus = String(statusInfo?.status || '').toLowerCase()
      if (statusInfo?.treasuryStatus === 'received') {
        setOnrampOrderStatus('successful')
        setOnrampUsdcReady(true)
        finishFlow()
        setMsg({ ok: true, text: 'Onramp already finalized.' })
        return
      }

      // The USDC landed in the user's wallet if the order is done OR the
      // wallet now holds at least the fee — don't block on a lagging status.
      const orderDone = /success|complete|confirmed|paid/.test(orderStatus)
      let usdcBalance = 0
      try {
        const accounts = await connection.getParsedTokenAccountsByOwner(owner, { mint: usdcMint })
        for (const a of accounts.value || []) {
          usdcBalance += Number((a.account.data as any)?.parsed?.info?.tokenAmount?.uiAmount || 0)
        }
      } catch { /* balance check is best-effort */ }
      if (!orderDone && usdcBalance + 1e-9 < feeUsdc) {
        setOnrampOrderStatus(orderStatus || 'pending')
        setMsg({ ok: false, text: `USDC hasn't arrived yet (status: ${orderStatus || 'pending'}). Waiting for it to land…` })
        return
      }

      const transfers: SplTransfer[] = [{
        mint: env.solanaUsdcMint,
        recipient: treasuryAddress,
        amountRaw: Math.round(feeUsdc * 1e6),
      }]
      const missingAtas = await countMissingDestinationAtas(connection, transfers)
      const solBalance = await connection.getBalance(owner).catch(() => 0)
      const neededLamports = BASE_TX_FEE_LAMPORTS + missingAtas * ATA_RENT_LAMPORTS

      let sig: string
      if (solBalance < neededLamports) {
        // No SOL for gas — Kora covers the network fee, paid in USDC.
        const res = await sendGaslessTransfers({ connection, owner, transfers, signTransaction: signSolanaTransaction })
        sig = res.signature
      } else {
        const tx = new Transaction()
        for (const ix of await buildSplTransferInstructions(connection, owner, owner, transfers)) tx.add(ix)
        tx.feePayer = owner
        tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash
        const signed = await signSolanaTransaction(tx)
        sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true })
        await connection.confirmTransaction(sig, 'confirmed')
      }

      setStatus(4, 'done')
      setOnrampOrderStatus('successful')
      setOnrampUsdcReady(true)
      setSummaries((s) => ({ ...s, 4: <span className="font-mono">{sig.slice(0, 8)}… · {feeUsdc} USDC</span> }))
      try { await zerospendApi.orderStatus(deposit.reference) } catch { /* server verifies on next poll */ }
      setFeeDueKey((k) => k + 1)
      window.setTimeout(() => setFeeDueKey((k) => k + 1), 3000)
      finishFlow()
      setMsg({ ok: true, text: 'Onramp finalized.' })
    } catch (e: any) {
      setStatus(4, 'error'); setMsg({ ok: false, text: e?.message || 'Fee payment failed' })
    } finally { setBusy(false) }
  }

  // ── Offramp ──────────────────────────────────────────────────
  const createOfframp = async () => {
    if (!token || !isAuthenticated) return setMsg({ ok: false, text: 'Set up ZeroSpend first.' })
    if (!accountNumber || !bankCode) return setMsg({ ok: false, text: 'Enter bank account details first.' })
    setBusy(true); setMsg(null); setStatus(2, 'loading')
    try {
      const { twoFactorToken: tf } = await zerospendApi.authorize2FA(token, 'pin', pin)
      setTwoFactorToken(tf)
      const res: any = await zerospendApi.offrampInitialize(token, tf, {
        amount: Number(tradeAmount), asset: asset.toLowerCase(), network: 'solana', currency: 'NGN', country: 'NG',
        // Match the mobile flow: send the resolved account holder name and
        // channel/reason instead of relying on backend defaults ('ZerooUser').
        beneficiary: {
          holder_type: 'INDIVIDUAL',
          holder_name: accountName || 'ZerooUser',
          account_number: accountNumber,
          bank_code: bankCode,
        },
        channel: 'BANK',
        reason: 'OTHER',
        email: account?.email,
      })
      const d = res?.data?.data?.deposit ?? res?.deposit ?? {}
      const ref = res?.data?.data?.reference ?? res?.reference ?? ''
      const feeUsdc = Number(res?.feeUsdc ?? res?.data?.feeUsdc ?? res?.zeroSpendFee?.amount ?? 0)
      const treasuryAddress = res?.treasury?.address ?? res?.data?.treasury?.address ?? ''
      const depositAmount = Number(d.amount ?? tradeAmount)
      const totalUsdc = Number(res?.totalUsdc ?? res?.data?.totalUsdc ?? depositAmount + feeUsdc)
      setDeposit({ address: d.address, reference: ref, feeUsdc, treasuryAddress, depositAmount, totalUsdc })
      setStatus(2, 'done')
      setSummaries((s) => ({ ...s, 2: <span className="font-mono break-all">{d.address || '—'}</span> }))
      setPin('')
      goTo(3)
    } catch (e: any) {
      // zerospendApi throws a plain Error whose message is already the
      // backend/Flipeet reason — there is no axios-style e.response here.
      const errMsg = e?.body?.details?.data?.message || e?.body?.details?.message || e?.message || 'Could not create offramp'
      setStatus(2, 'error'); setMsg({ ok: false, text: errMsg })
    } finally { setBusy(false) }
  }

  const sendOfframpFromWallet = async () => {
    if (!privyAddress) return setMsg({ ok: false, text: 'No Privy Solana wallet connected.' })
    if (!deposit.address) return setMsg({ ok: false, text: 'No deposit address. Create offramp first.' })
    // Offramp steps: 0 quote, 1 account, 2 create, 3 send, 4 verify, 5 done.
    setBusy(true); setMsg(null); setStatus(3, 'loading')
    try {
      const connection = new Connection(RPC, 'confirmed')
      const owner = new PublicKey(privyAddress)
      const depositAmount = Number(deposit.depositAmount ?? tradeAmount)
      const feeUsdc = Number(deposit.feeUsdc ?? estimateTradeFeeUsdc('offramp', tradeAmount))
      const assetMint = asset === 'USDC' ? env.solanaUsdcMint : 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
      const transfers: SplTransfer[] = [
        { mint: assetMint, recipient: deposit.address, amountRaw: Math.round(depositAmount * 1e6) },
      ]
      if (feeUsdc > 0 && deposit.treasuryAddress) {
        transfers.push({
          mint: env.solanaUsdcMint,
          recipient: deposit.treasuryAddress,
          amountRaw: Math.round(feeUsdc * 1e6),
        })
      }

      const missingAtas = await countMissingDestinationAtas(connection, transfers)
      const solBalance = await connection.getBalance(owner).catch(() => 0)
      const neededLamports = BASE_TX_FEE_LAMPORTS + missingAtas * ATA_RENT_LAMPORTS

      let sig: string
      if (solBalance < neededLamports) {
        // No SOL for gas — Kora covers the network fee, paid in USDC.
        const res = await sendGaslessTransfers({ connection, owner, transfers, signTransaction: signSolanaTransaction })
        sig = res.signature
      } else {
        const tx = new Transaction()
        for (const ix of await buildSplTransferInstructions(connection, owner, owner, transfers)) tx.add(ix)
        tx.feePayer = owner
        tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash
        const signed = await signSolanaTransaction(tx)
        sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true })
        await connection.confirmTransaction(sig, 'confirmed')
      }

      setStatus(3, 'done')
      setSummaries((s) => ({ ...s, 3: <span className="font-mono">{sig.slice(0, 8)}…</span> }))
      setMsg({ ok: true, text: `Sent ${depositAmount} ${asset} + ${feeUsdc} USDC fee. Verifying…` })
      setTimeout(() => verifyOfframp(), 2000)
    } catch (e: any) {
      setStatus(3, 'error'); setMsg({ ok: false, text: e?.message || 'Send failed' })
    } finally { setBusy(false) }
  }

  const verifyOfframp = async () => {
    setBusy(true); setMsg(null); setStatus(4, 'loading')
    try {
      let status = 'pending'
      for (let i = 0; i < 10; i++) {
        await sleep(2000)
        if (deposit.reference) {
          try {
            const s: any = await zerospendApi.orderStatus(deposit.reference)
            status = String(s?.status || status).toLowerCase()
          } catch { /* keep polling */ }
        }
        if (/success|complete|confirmed|failed/i.test(status)) break
      }
      if (/failed/i.test(status)) throw new Error('Transfer failed')
      if (!/success|complete|confirmed/i.test(status)) {
        setStatus(4, 'active')
        setMsg({ ok: true, text: 'Still pending — payout is processing. Check status again shortly.' })
        return
      }
      setStatus(4, 'done')
      setSummaries((s) => ({ ...s, 4: <span>Confirmed · ₦{Number(quoteEstimate()).toLocaleString()}</span> }))
      setStatus(5, 'done'); setStepIndex(5)
      setMsg({ ok: true, text: 'Confirmed. Naira is on its way to your account.' })
    } catch (e: any) {
      setStatus(4, 'error'); setMsg({ ok: false, text: e?.message || 'Verification failed' })
    } finally { setBusy(false) }
  }

  // ── Send Token ───────────────────────────────────────────────
  const submitSendToken = async () => {
    if (!privyAddress) return setMsg({ ok: false, text: 'No Privy Solana wallet connected.' })
    if (!sendMint) return setMsg({ ok: false, text: 'Select a token first.' })
    const amount = Number(sendAmount)
    if (!Number.isFinite(amount) || amount <= 0) return setMsg({ ok: false, text: 'Enter a valid amount.' })
    let dest: PublicKey
    try { dest = new PublicKey(recipient) } catch { return setMsg({ ok: false, text: 'Invalid recipient address.' }) }
    setBusy(true); setMsg(null)
    try {
      const connection = new Connection(RPC, 'confirmed')
      const owner = new PublicKey(privyAddress)

      if (sendMint === 'SOL') {
        const tx = new Transaction()
        tx.add(SystemProgram.transfer({ fromPubkey: owner, toPubkey: dest, lamports: Math.round(amount * 1e9) }))
        tx.feePayer = owner
        tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash
        const signed = await signSolanaTransaction(tx)
        setStatus(2, 'done')
        setStatus(3, 'loading')
        const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true })
        setStatus(3, 'done')
        setStatus(4, 'loading')
        await connection.confirmTransaction(sig, 'confirmed')
        setStatus(4, 'done')
        setSummaries((s) => ({ ...s, 4: <span className="font-mono">{sig.slice(0, 8)}…</span> }))
        setMsg({ ok: true, text: `Sent. Signature: ${sig}` })
        setSendMint(''); setRecipient(''); setSendAmount('')
        return
      }

      const token = tokens.find((t) => t.mint === sendMint)
      if (!token) throw new Error('Token not found in wallet.')
      const transfers: SplTransfer[] = [{
        mint: sendMint,
        recipient: dest.toBase58(),
        amountRaw: Math.round(amount * 10 ** token.decimals),
      }]

      const missingAtas = await countMissingDestinationAtas(connection, transfers)
      const solBalance = await connection.getBalance(owner).catch(() => 0)
      const neededLamports = BASE_TX_FEE_LAMPORTS + missingAtas * ATA_RENT_LAMPORTS

      if (solBalance < neededLamports) {
        // No SOL for gas — Kora covers the network fee, paid in USDC.
        setStatus(2, 'loading')
        const res = await sendGaslessTransfers({ connection, owner, transfers, signTransaction: signSolanaTransaction })
        setStatus(2, 'done')
        setStatus(3, 'done')
        setStatus(4, 'done')
        setSummaries((s) => ({ ...s, 4: <span className="font-mono">{res.signature.slice(0, 8)}…</span> }))
        setMsg({ ok: true, text: `Sent. Signature: ${res.signature}` })
        setSendMint(''); setRecipient(''); setSendAmount('')
        return
      }

      const tx = new Transaction()
      for (const ix of await buildSplTransferInstructions(connection, owner, owner, transfers)) tx.add(ix)
      tx.feePayer = owner
      tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash

      // Pre-flight so the real reason surfaces instead of a raw simulation error.
      try {
        const sim = await connection.simulateTransaction(tx)
        if (sim?.value?.err) {
          const logs = (sim.value.logs || []).slice(-4).join(' | ')
          throw new Error(`Transaction would fail: ${JSON.stringify(sim.value.err)}${logs ? ` — ${logs}` : ''}`)
        }
      } catch (simErr: any) {
        if (String(simErr?.message || '').startsWith('Transaction would fail')) throw simErr
      }

      const signed = await signSolanaTransaction(tx)
      setStatus(2, 'done')

      setStatus(3, 'loading')
      const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true })
      setStatus(3, 'done')

      setStatus(4, 'loading')
      await connection.confirmTransaction(sig, 'confirmed')
      setStatus(4, 'done')
      setSummaries((s) => ({ ...s, 4: <span className="font-mono">{sig.slice(0, 8)}…</span> }))
      setMsg({ ok: true, text: `Sent. Signature: ${sig}` })
      setSendMint(''); setRecipient(''); setSendAmount('')
    } catch (e: any) {
      setStatus(stepIndex, 'error'); setMsg({ ok: false, text: e?.message || 'Send failed' })
    } finally { setBusy(false) }
  }

  const nodeCls = (s: StepStatus) =>
    s === 'done' ? 'bg-green-500 border-green-500 text-white'
    : s === 'loading' ? 'border-black text-black bg-white'
    : s === 'error' ? 'bg-red-500 border-red-500 text-white'
    : s === 'active' ? 'border-black bg-white text-black'
    : 'border-gray-200 text-gray-400 bg-white'

  const sendNairaFee = Number(ngnAmount) > 10000 ? 40 : 0

  const renderStepContent = (key: string) => {
    switch (key) {
      case 'details':
        return (
          <>
            <Field label="Amount (NGN)"><input className={inputCls} value={ngnAmount} onChange={(e) => setNgnAmount(e.target.value)} placeholder="5000" inputMode="decimal" /></Field>
            <Field label="Account Number"><input className={inputCls} value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="0123456789" inputMode="numeric" /></Field>
            <Field label="Bank">
              <button type="button" onClick={() => { setBankSearch(''); setBankModalOpen(true) }} className={inputCls + ' text-left'}>{bankName || 'Select a bank'}</button>
            </Field>
            {resolving ? (
              <p className="text-xs text-gray-500 mb-3">Resolving account…</p>
            ) : accountName ? (
              <p className="text-xs text-gray-600 mb-3">Account name: <span className="font-semibold text-black">{accountName}</span></p>
            ) : accountNumber.length === 10 && bankCode ? (
              <p className="text-xs text-red-500 mb-3">Could not resolve account name.</p>
            ) : null}
            <button onClick={() => goTo(1)} disabled={!accountName} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">Continue</button>
          </>
        )
      case 'review': {
        const dest = active === 'send-token' ? recipient : `${accountNumber || '—'} · ${bankName || bankCode || '—'}`
        return (
          <>
            <p className="text-[10px] text-gray-400 uppercase tracking-wider">Sending to</p>
            <p className="text-sm font-mono text-black break-all mb-3">{dest || '—'}</p>
            {editing ? (
              <>
                {active === 'send-token' ? (
                  <Field label="Recipient Address"><input className={inputCls} value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Solana address" /></Field>
                ) : (
                  <>
                    <Field label="Account Number"><input className={inputCls} value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="0123456789" inputMode="numeric" /></Field>
                    <Field label="Bank Code"><input className={inputCls} value={bankCode} onChange={(e) => setBankCode(e.target.value)} placeholder="058" inputMode="numeric" /></Field>
                  </>
                )}
                <button onClick={() => setEditing(false)} className="w-full border border-gray-200 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-50">Save</button>
              </>
            ) : (
              <>
                <button onClick={() => setEditing(true)} className="w-full border border-gray-200 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-50 mb-2">Update</button>
                <button onClick={() => goTo(active === 'offramp' ? 3 : 2)} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900">Confirm</button>
              </>
            )}
          </>
        )
      }
      case 'authorize':
        return (
          <>
            {sendNairaFee > 0 && (
              <p className="text-xs text-gray-500 mb-3">
                A ₦{sendNairaFee.toLocaleString()} fee applies (amounts over ₦10,000). Total debit: <span className="font-semibold text-black">₦{(Number(ngnAmount) + sendNairaFee).toLocaleString()}</span>.
              </p>
            )}
            <Field label="PIN"><input className={inputCls} value={pin} onChange={(e) => setPin(e.target.value)} placeholder="••••" type="password" inputMode="numeric" /></Field>
            <button onClick={submitSendNaira} disabled={busy} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">{busy ? 'Authorizing…' : 'Authorize & Send'}</button>
          </>
        )
      case 'quote':
        return (
          <>
            <Field label="Asset">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAssetMenuOpen((o) => !o)}
                  className={inputCls + ' flex items-center justify-between text-left'}
                >
                  <span className="inline-flex items-center gap-2">
                    <TokenLogo symbol={asset} size={20} />
                    <span>{asset}</span>
                  </span>
                  <ChevronDown size={16} strokeWidth={2} className={`text-gray-400 transition-transform ${assetMenuOpen ? 'rotate-180' : ''}`} />
                </button>
                {assetMenuOpen && (
                  <div className="absolute left-0 right-0 z-20 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg p-1">
                    {(['USDC', 'USDT'] as const).map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => { setAsset(sym); setAssetMenuOpen(false) }}
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm hover:bg-gray-50 ${asset === sym ? 'bg-gray-50 font-semibold text-black' : 'text-gray-700'}`}
                      >
                        <TokenLogo symbol={sym} size={20} />
                        <span>{sym}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </Field>
            <Field label={active === 'onramp' ? <>Amount (<strong className="font-bold text-gray-700">Naira</strong>)</> : `Amount (${asset})`}><input className={inputCls} value={tradeAmount} onChange={(e) => setTradeAmount(e.target.value)} placeholder={active === 'onramp' ? String(MIN_ONRAMP_NGN) : '100'} inputMode="decimal" /></Field>
            {active === 'onramp' && (
              <p className={`text-xs mb-3 -mt-2 ${Number(tradeAmount) > 0 && Number(tradeAmount) < MIN_ONRAMP_NGN ? 'text-red-500' : 'text-gray-400'}`}>
                Minimum onramp amount is ₦{MIN_ONRAMP_NGN.toLocaleString()}
              </p>
            )}
            <div className="mb-3 p-3 rounded-lg bg-gray-50 border border-gray-100">
              {rateLoading ? (
                <p className="text-xs text-gray-500">Fetching rate…</p>
              ) : rate && Number(tradeAmount) > 0 ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="text-[10px] text-gray-400 uppercase tracking-wider">You send</p>
                    <p className="text-sm font-semibold text-black truncate">
                      {active === 'onramp' ? `₦${Number(tradeAmount).toLocaleString()}` : <><TokenLogo symbol={asset} /> {tradeAmount} {asset}</>}
                    </p>
                  </div>
                  <span className="text-gray-400 shrink-0">→</span>
                  <div className="text-right min-w-0">
                    <p className="text-[10px] text-gray-400 uppercase tracking-wider">You receive</p>
                    <p className="text-sm font-semibold text-black truncate">
                      {active === 'onramp' ? <><TokenLogo symbol={asset} /> {quoteEstimate()} {asset}</> : `₦${Number(quoteEstimate()).toLocaleString()}`}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-gray-500">Enter an amount to see the rate.</p>
              )}
            </div>
            {Number(tradeAmount) > 0 && (() => {
              const kind = active === 'onramp' ? 'onramp' : 'offramp'
              const fee = estimateTradeFeeUsdc(kind, tradeAmount)
              const feeNgn = rate ? fee * rate : null
              return (
                <div className="mb-3">
                  <p className="text-xs text-gray-500">
                    Fee (1% in USDC): <span className="font-semibold text-black">{fee.toLocaleString(undefined, { maximumFractionDigits: 6 })} USDC</span>
                    {feeNgn ? <> (≈ ₦{feeNgn.toLocaleString(undefined, { maximumFractionDigits: 2 })})</> : null}
                  </p>
                  {kind === 'offramp' && (
                    <p className="text-xs text-gray-500 mt-1">
                      Total you send: <span className="font-semibold text-black">{(Number(tradeAmount) + fee).toLocaleString(undefined, { maximumFractionDigits: 6 })} USDC</span> — {Number(tradeAmount)} to Flipeet + {fee} fee (gas paid in USDC if you have no SOL).
                    </p>
                  )}
                </div>
              )
            })()}
            {(active !== 'onramp' || Number(tradeAmount) >= MIN_ONRAMP_NGN) && (
              <button onClick={() => goTo(1)} disabled={!rate || busy} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">Continue</button>
            )}
          </>
        )
      case 'wallet': {
        const dest = receiveAddress || privyAddress
        return (
          <>
            <p className="text-[10px] text-gray-400 uppercase tracking-wider">USDC will be sent to</p>
            <p className="text-sm font-mono text-black break-all mb-3">{dest || '—'}</p>
            {editing ? (
              <>
                <Field label="Receiving Solana Address">
                  <input className={inputCls} value={receiveAddress || privyAddress} onChange={(e) => setReceiveAddress(e.target.value)} placeholder="Solana address" />
                </Field>
                <button onClick={() => setEditing(false)} className="w-full border border-gray-200 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-50">Save</button>
              </>
            ) : (
              <>
                <button onClick={() => setEditing(true)} className="w-full border border-gray-200 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-50 mb-2">Update</button>
                <button onClick={() => goTo(2)} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900">Confirm</button>
              </>
            )}
          </>
        )
      }
      case 'account':
        return (
          <>
            <Field label="Account Number"><input className={inputCls} value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="0123456789" inputMode="numeric" /></Field>
            <Field label="Bank">
              <button type="button" onClick={() => { setBankSearch(''); setBankModalOpen(true) }} className={inputCls + ' text-left'}>{bankName || 'Select a bank'}</button>
            </Field>
            {resolving ? (
              <p className="text-xs text-gray-500 mb-3">Resolving account…</p>
            ) : accountName ? (
              <p className="text-xs text-gray-600 mb-3">Account name: <span className="font-semibold text-black">{accountName}</span></p>
            ) : accountNumber.length === 10 && bankCode ? (
              <p className="text-xs text-red-500 mb-3">Could not resolve account name.</p>
            ) : null}
            <button onClick={() => goTo(2)} disabled={!accountName} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">Continue</button>
          </>
        )
      case 'create':
        return active === 'onramp' ? (
          <>
            <p className="text-xs text-gray-500 mb-3">We'll create a Flipeet order and give you an account to pay into.</p>
            <Field label="PIN"><input className={inputCls} value={pin} onChange={(e) => setPin(e.target.value)} placeholder="••••" type="password" inputMode="numeric" /></Field>
            <button onClick={createOnramp} disabled={busy} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">{busy ? 'Creating…' : 'Create Order'}</button>
          </>
        ) : (
          <>
            <p className="text-xs text-gray-500 mb-3">We'll give you a Solana address to send the USDC to.</p>
            <Field label="PIN"><input className={inputCls} value={pin} onChange={(e) => setPin(e.target.value)} placeholder="••••" type="password" inputMode="numeric" /></Field>
            <button onClick={createOfframp} disabled={busy} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">{busy ? 'Creating…' : 'Get Deposit Address'}</button>
          </>
        )
      case 'send':
        if (active === 'onramp') {
          return (
            <>
              {deposit.account_number && (
                <div className="mb-3 p-3 rounded-lg bg-gray-50 border border-gray-100 text-xs text-gray-600">
                  <p className="text-[10px] uppercase tracking-wider text-gray-400">Pay to</p>
                  <p className="text-sm font-semibold text-black">{deposit.bank_name || 'Flipeet'}</p>
                  <p className="font-mono text-black">{deposit.account_number}</p>
                </div>
              )}
              <p className="text-xs text-gray-500 mb-3">Pay from your ZeroSpend Naira balance, or transfer from any Nigerian bank to the account above.</p>
              <p className="text-xs text-gray-500 mb-3">
                After the USDC arrives, finalize the order (1% fee:{' '}
                <span className="font-semibold text-black">{(deposit.feeUsdc ?? estimateTradeFeeUsdc('onramp', tradeAmount)).toLocaleString(undefined, { maximumFractionDigits: 6 })} USDC</span>).
              </p>
              <button onClick={payFromBalance} disabled={busy} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">{busy ? 'Paying…' : `Pay ₦${Number(tradeAmount).toLocaleString()} from balance`}</button>
            </>
          )
        }
        // Offramp — Pay from wallet
        return (
          <>
            {deposit.address && (
              <div className="mb-3 p-3 rounded-lg bg-gray-50 border border-gray-100 text-xs text-gray-600 break-all">
                <p className="text-[10px] uppercase tracking-wider text-gray-400">Deposit address</p>
                <div className="flex items-center gap-2">
                  <p className="font-mono text-black flex-1 min-w-0 truncate">{deposit.address}</p>
                  <button
                    onClick={() => { if (deposit.address) { navigator.clipboard.writeText(deposit.address); setMsg({ ok: true, text: 'Address copied' }) } }}
                    className="px-2 py-1 text-xs border border-gray-200 rounded hover:bg-gray-100 shrink-0"
                    type="button"
                  >
                    Copy
                  </button>
                </div>
              </div>
            )}
            <p className="text-xs text-gray-500 mb-2">
              Your {asset} balance: <span className="font-semibold text-black">
                {tokens.find(t => t.symbol === asset)?.amount.toLocaleString() || '0'} {asset}
              </span>
            </p>
            {(() => {
              const feeUsdc = Number(deposit.feeUsdc ?? estimateTradeFeeUsdc('offramp', tradeAmount))
              const depositAmount = Number(deposit.depositAmount ?? tradeAmount)
              return (
                <>
                  <p className="text-xs text-gray-500 mb-1">
                    Fee (1% in USDC): <span className="font-semibold text-black">{feeUsdc.toLocaleString(undefined, { maximumFractionDigits: 6 })} USDC</span>
                    {rate ? <> (≈ ₦{(feeUsdc * rate).toLocaleString(undefined, { maximumFractionDigits: 0 })})</> : null}
                  </p>
                  <p className="text-xs text-gray-500 mb-3">
                    Total you send: <span className="font-semibold text-black">{(depositAmount + feeUsdc).toLocaleString(undefined, { maximumFractionDigits: 6 })} USDC</span> — Flipeet gets {depositAmount} {asset}, fee {feeUsdc} USDC (gas in USDC if you have no SOL).
                  </p>
                </>
              )
            })()}
            <button onClick={sendOfframpFromWallet} disabled={busy} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">
              {busy ? 'Sending…' : `Pay ${tradeAmount} {asset} from wallet`}
            </button>
          </>
        )
      case 'verify':
        if (active === 'offramp') {
          return (
            <>
              <p className="text-xs text-gray-500 mb-3">Verifying the transaction on-chain and confirming Naira payout…</p>
              <button onClick={verifyOfframp} disabled={busy} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">
                {busy ? 'Verifying…' : 'Check Status'}
              </button>
            </>
          )
        }
        return null
      case 'fee': {
        if (active !== 'onramp') return null
        const feeUsdc = Number(deposit.feeUsdc ?? estimateTradeFeeUsdc('onramp', tradeAmount))
        const status = String(onrampOrderStatus || '').toLowerCase()
        const ready = status === 'successful' || onrampUsdcReady
        return (
          <>
            <p className={`text-xs mb-3 ${ready ? 'text-green-700' : status === 'failed' ? 'text-red-500' : 'text-gray-500'}`}>
              {status === 'failed'
                ? 'This onramp order failed. Start a new onramp.'
                : ready
                  ? 'Ready to finalize.'
                  : <>Waiting for your USDC to arrive… <span className="text-gray-400">({status || 'pending'})</span></>}
            </p>
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="text-gray-500">Fee</span>
              <span className="font-semibold text-black">{feeUsdc.toLocaleString(undefined, { maximumFractionDigits: 6 })} USDC</span>
            </div>
            <button onClick={payOnrampFee} disabled={busy || status === 'failed'} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">
              {busy ? 'Working…' : 'Finalize'}
            </button>
            {status !== 'failed' && (
              <button onClick={payLater} disabled={busy} className="w-full mt-2 border border-gray-200 py-2.5 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                Finalize later
              </button>
            )}
          </>
        )
      }
      case 'prepare':
        return (
          <>
            <Field label="Token">
              <select className={inputCls} value={sendMint} onChange={(e) => setSendMint(e.target.value)}>
                <option value="">Select a token</option>
                <option value="SOL">SOL — {sol.toLocaleString()}</option>
                {tokens.map((t) => <option key={t.mint} value={t.mint}>{t.symbol} — {t.amount.toLocaleString()}</option>)}
              </select>
            </Field>
            <Field label="Recipient Address"><input className={inputCls} value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Solana address" /></Field>
            <Field label="Amount"><input className={inputCls} value={sendAmount} onChange={(e) => setSendAmount(e.target.value)} placeholder="0.0" inputMode="decimal" /></Field>
            <button onClick={() => goTo(1)} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900">Continue</button>
          </>
        )
      case 'sign':
        return <button onClick={submitSendToken} disabled={busy} className="w-full bg-green-800 text-white py-3 rounded-lg font-medium hover:bg-green-900 disabled:opacity-60">{busy ? 'Signing…' : 'Sign & Send'}</button>
      default:
        return null
    }
  }

  return (
    <main className="w-full px-6 py-6">
      <div className="mb-3 lg:mb-6">
        <h1 className="text-2xl font-bold text-black mb-1">Actions</h1>
        <p className="text-sm text-gray-500">Send, buy and sell from your self-custody wallet</p>
      </div>

      {unpaidOnrampFees.length > 0 && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>
            Onramp not finalized: <strong>{unpaidOnrampFees[0].feeUsdc.toLocaleString(undefined, { maximumFractionDigits: 6 })} USDC</strong>
          </span>
          <button
            type="button"
            onClick={() => resumeOnrampFee(unpaidOnrampFees[0])}
            className="shrink-0 rounded-lg bg-green-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-900"
          >
            Finalize
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 lg:gap-6">
        {/* LEFT — square action buttons (laptop only) */}
        <div className="relative hidden lg:block">
          <div className="hidden lg:grid grid-cols-4 gap-3 w-full">
            {ACTIONS.map((a) => (
              <button
                key={a.id}
                onClick={() => { if (a.id === 'airtime') navigate('/bills'); else resetFlow(a.id) }}
                className={`aspect-square rounded-xl border flex flex-col items-center justify-center gap-1 p-2 transition-all ${
                  active === a.id
                    ? 'bg-green-50 border-green-800 text-green-800'
                    : 'bg-gray-50 border-gray-200 text-gray-600 hover:border-gray-400'
                }`}
              >
                {a.icon}
                <span className="text-xs font-semibold leading-none">{a.label}</span>
              </button>
            ))}
          </div>
          <div className="h-24" aria-hidden />
        </div>

        {/* RIGHT — vertical step progress */}
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <h3 className="text-lg font-bold text-black mb-5">{ACTIONS.find((a) => a.id === active)?.label}</h3>
          <ol className="relative">
            {flow.map((s, i) => {
              const st = statuses[i] || 'pending'
              return (
                <li key={s.key} className="relative pl-14 pb-6 last:pb-0">
                  {i < flow.length - 1 && (
                    <span className={`absolute left-[17px] top-9 bottom-0 w-px ${st === 'done' ? 'bg-green-500' : 'bg-gray-200'}`} />
                  )}
                  <span className={`absolute left-0 top-0 w-9 h-9 rounded-full border-2 flex items-center justify-center text-sm font-semibold ${nodeCls(st)}`}>
                    {st === 'done' ? <Check /> : st === 'loading' ? <Spinner /> : st === 'error' ? '!' : i + 1}
                  </span>
                  <div className="pt-1">
                    <p className={`text-base font-semibold ${st === 'pending' ? 'text-gray-500' : 'text-black'}`}>{s.title}</p>
                    {st === 'done' && summaries[i] && (
                      <p className="text-sm text-gray-600 mt-1">{summaries[i]}</p>
                    )}
                    {i === stepIndex && st !== 'loading' && (
                      <div className="mt-3">{renderStepContent(s.key)}</div>
                    )}
                    {i === stepIndex && st === 'loading' && (
                      <p className="text-sm text-gray-500 mt-2">Working…</p>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        </div>
      </div>

      {/* Status toast */}
      {msg && createPortal(
        <div
          role="status"
          className={`fixed bottom-6 right-6 z-[80] flex items-start gap-2 max-w-sm px-4 py-3 rounded-xl shadow-lg border bg-white text-sm ${msg.ok ? 'border-green-200 text-green-900' : 'border-red-200 text-red-900'}`}
        >
          <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${msg.ok ? 'bg-green-500' : 'bg-red-500'}`} />
          <p className="flex-1">{msg.text}</p>
          <button
            type="button"
            onClick={() => setMsg(null)}
            aria-label="Dismiss"
            className="text-gray-400 hover:text-black text-xs leading-none"
          >
            ✕
          </button>
        </div>,
        document.body
      )}

      {/* Bank selector modal (shared by Send Naira and Offramp) */}
      {bankModalOpen && createPortal(
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60]" onClick={() => setBankModalOpen(false)}>
          <div className="bg-white rounded-xl p-4 w-full max-w-md mx-4" onClick={(e) => e.stopPropagation()}>
            <input className={inputCls} placeholder="Search bank..." value={bankSearch} onChange={(e) => setBankSearch(e.target.value)} autoFocus />
            <div className="max-h-64 overflow-y-auto mt-2">
              {banks.filter((b) => b.name.toLowerCase().includes(bankSearch.toLowerCase())).map((b) => (
                <button key={`${b.code}-${b.name}`} type="button" onClick={() => { setBankCode(b.code); setBankName(b.name); setBankSearch(''); setBankModalOpen(false) }} className={`block w-full text-left px-3 py-2 text-sm hover:bg-gray-100 ${bankCode === b.code ? 'bg-gray-100 font-semibold' : ''}`}>{b.name}</button>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Floating circular action button (mobile only) */}
      <button
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        aria-label="More actions"
        className="lg:hidden fixed right-6 bottom-6 z-40 w-14 h-14 rounded-full bg-green-800 text-white flex items-center justify-center shadow-lg hover:bg-green-900 transition-transform active:scale-95"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Overlay list — pans over content, does not affect layout (mobile only) */}
      {menuOpen && (
        <div className="lg:hidden fixed right-6 bottom-24 z-50 w-56 bg-white border border-gray-200 rounded-xl shadow-lg p-1">
            {ACTIONS.map((a) => (
              <button
                key={a.id}
                onClick={() => { if (a.id === 'airtime') { navigate('/bills'); setMenuOpen(false); } else { resetFlow(a.id); setMenuOpen(false); } }}
                className={`block w-full text-left px-3 py-2 text-sm rounded-lg hover:bg-gray-100 ${
                  active === a.id ? 'bg-gray-100 font-semibold' : ''
                }`}
              >
                {a.label}
              </button>
            ))}
        </div>
      )}
    </main>
  )
}