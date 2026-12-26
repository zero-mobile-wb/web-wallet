import { useCallback, useEffect, useState } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { Connection, PublicKey, Transaction } from '@solana/web3.js'
import { mapPrivyUser, isSolanaAddress, usePrivyChains } from '../lib/privy.tsx'
import { useAuth } from '../contexts/AuthContext'
import { zerospendApi } from '../services/zerospend'
import { env } from '../lib/env'
import { ATA_RENT_LAMPORTS, buildSplTransferInstructions, countMissingDestinationAtas, type SplTransfer } from '../lib/solanaTransfers'
import { sendGaslessTransfers } from '../lib/kora'
import { CheckCircle2, AlertCircle, Info, ShieldCheck, Clock, X, Copy, Check } from 'lucide-react'
import mtnLogo from '../assets/networks/mtn.svg'
import airtelLogo from '../assets/networks/airtel.svg'
import gloLogo from '../assets/networks/glo.svg'
import nineMobileLogo from '../assets/networks/9mobile.svg'

// Official USDC icon (CoinGecko)
const usdcLogo = 'https://assets.coingecko.com/coins/images/6319/large/USD_Coin_icon.png'

const RPC = env.rpcFastUrl
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

type Step = 'idle' | 'pay' | 'verify' | 'done'
type Mode = 'airtime' | 'data' | 'gaming' | 'ai' | 'entertainment' | 'electricity'
type DataPlan = {
  id: string
  value: string
  ngnAmount: number
  usdcAmount: number
  feeUsdc: number
  totalUsdc: number
}
type CatalogPackage = {
  id: string
  label: string
  value: string
  amount: number | null
  ngnAmount: number | null
  usdcAmount: number
  feeUsdc: number
  totalUsdc: number
}
type CatalogProduct = {
  id: string
  name: string
  image: string
  currency: string
  recipientType: string
  packages: CatalogPackage[]
}
type OrderSummary = {
  type: Mode
  network: string
  phone: string
  ngnAmount: number
  bundle?: string
}

const MODE_TABS: { id: Mode; label: string }[] = [
  { id: 'airtime', label: 'Airtime' },
  { id: 'data', label: 'Data' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'ai', label: 'AI' },
  { id: 'entertainment', label: 'Entertainment' },
  { id: 'electricity', label: 'Electricity' },
]

const isCatalogMode = (m: Mode) => m === 'gaming' || m === 'ai' || m === 'entertainment' || m === 'electricity'

const NETWORKS = [
  { label: 'MTN', value: 'MTN', logo: mtnLogo, min: '₦5' },
  { label: 'Airtel', value: 'Airtel', logo: airtelLogo, min: '₦50' },
  { label: 'GLO', value: 'GLO', logo: gloLogo, min: '₦10' },
  { label: '9mobile', value: '9mobile', logo: nineMobileLogo, min: '₦5000' },
]

const NGN_RATE = 1449
const FEE_RATE = 0.10

const inputCls =
  'w-full px-3.5 py-2.5 rounded-lg border border-gray-200 text-sm text-black placeholder:text-gray-400 focus:outline-none focus:border-green-700 focus:ring-1 focus:ring-green-700/10 transition-colors disabled:bg-gray-50 disabled:text-gray-500'

const primaryBtnCls =
  'w-full py-3 rounded-lg text-sm font-semibold transition-colors bg-green-800 text-white hover:bg-green-900 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed'

const secondaryBtnCls =
  'w-full py-3 rounded-lg border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-60 disabled:cursor-not-allowed'

const formatBundle = (value: string) => value.replace(/\bgb\b/gi, 'GB')

export default function BillsPage() {
  const { token, account } = useAuth()
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const address = isSolanaAddress(privyUser?.walletAddress)
    ? privyUser!.walletAddress!
    : ''
  const { signSolanaTransaction } = usePrivyChains()

  const [mode, setMode] = useState<Mode>('airtime')
  const [step, setStep] = useState<Step>('idle')
  const [network, setNetwork] = useState<string>('')
  const [phone, setPhone] = useState<string>('')
  const [pin, setPin] = useState<string>('')
  const [amountNgn, setAmountNgn] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const [usdcAmount, setUsdcAmount] = useState<number | null>(null)
  const [feeUsdc, setFeeUsdc] = useState<number | null>(null)
  const [totalUsdc, setTotalUsdc] = useState<number | null>(null)

  const [plans, setPlans] = useState<DataPlan[]>([])
  const [plansLoading, setPlansLoading] = useState(false)
  const [plansError, setPlansError] = useState('')
  const [selectedPlanId, setSelectedPlanId] = useState('')

  const [reference, setReference] = useState<string>('')
  const [depositAddress, setDepositAddress] = useState<string>('')
  const [depositAmount, setDepositAmount] = useState<number | null>(null)
  const [treasuryAddress, setTreasuryAddress] = useState<string>('')
  const [statusText, setStatusText] = useState<string>('')
  const [orderSummary, setOrderSummary] = useState<OrderSummary | null>(null)

  const [catalog, setCatalog] = useState<CatalogProduct[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState('')
  const [selectedProductId, setSelectedProductId] = useState('')
  const [selectedPackageId, setSelectedPackageId] = useState('')
  const [meterNumber, setMeterNumber] = useState('')
  const [redemption, setRedemption] = useState<{ code?: string; pin?: string; instructions?: string; link?: string } | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  const quoteUsdc = useCallback(() => {
    const n = Number(amountNgn)
    if (!n || n <= 0) { setUsdcAmount(null); setFeeUsdc(null); setTotalUsdc(null); return }
    const usdc = n / NGN_RATE
    const fee = Math.round((usdc * FEE_RATE) * 1e6) / 1e6
    const total = Math.round((usdc + fee) * 1e6) / 1e6
    setUsdcAmount(usdc)
    setFeeUsdc(fee)
    setTotalUsdc(total)
  }, [amountNgn])

  useEffect(() => { quoteUsdc() }, [amountNgn, quoteUsdc])

  // Lock background scroll while the payment modal is open.
  useEffect(() => {
    if (step !== 'pay') return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [step])

  // Load data bundles for the selected network (Data mode).
  useEffect(() => {
    if (mode !== 'data') return
    if (!network) {
      setPlans([]); setPlansError(''); setSelectedPlanId('')
      return
    }
    let cancelled = false
    setPlansLoading(true)
    setPlansError('')
    setSelectedPlanId('')
    setPlans([])
    zerospendApi.dataPlans(network, token ?? undefined)
      .then((res) => {
        if (cancelled) return
        setPlans(res.plans || [])
        if (!res.available || !(res.plans || []).length) {
          setPlansError(`Data bundles are not available for ${network} yet.`)
        }
      })
      .catch((e: any) => {
        if (cancelled) return
        setPlans([])
        setPlansError(e?.message || 'Could not load data plans')
      })
      .finally(() => { if (!cancelled) setPlansLoading(false) })
    return () => { cancelled = true }
  }, [mode, network, token])

  // Load catalog products for gift card / electricity tabs.
  useEffect(() => {
    if (!isCatalogMode(mode)) {
      setCatalog([]); setCatalogError(''); setSelectedProductId(''); setSelectedPackageId('')
      return
    }
    if (!token) return
    let cancelled = false
    setCatalogLoading(true)
    setCatalogError('')
    setCatalog([])
    setSelectedProductId('')
    setSelectedPackageId('')
    zerospendApi.catalog(mode, token)
      .then((products) => { if (!cancelled) setCatalog((products || []) as CatalogProduct[]) })
      .catch((e: any) => {
        if (cancelled) return
        setCatalog([])
        setCatalogError(e?.message || 'Could not load products')
      })
      .finally(() => { if (!cancelled) setCatalogLoading(false) })
    return () => { cancelled = true }
  }, [mode, token])

  const isCatalog = isCatalogMode(mode)
  const selectedPlan = plans.find((p) => p.id === selectedPlanId) || null
  const selectedCatalogProduct = catalog.find((p) => p.id === selectedProductId) || null
  const selectedCatalogPackage = selectedCatalogProduct?.packages.find((p) => p.id === selectedPackageId) || null

  const preview = isCatalog
    ? (selectedCatalogPackage
      ? {
          label: selectedCatalogPackage.label,
          usdcAmount: selectedCatalogPackage.usdcAmount,
          feeUsdc: selectedCatalogPackage.feeUsdc,
          totalUsdc: selectedCatalogPackage.totalUsdc,
        }
      : null)
    : mode === 'data'
      ? (selectedPlan
        ? {
            label: formatBundle(selectedPlan.value),
            usdcAmount: selectedPlan.usdcAmount,
            feeUsdc: selectedPlan.feeUsdc,
            totalUsdc: selectedPlan.totalUsdc,
          }
        : null)
      : (totalUsdc != null && usdcAmount != null && feeUsdc != null
        ? {
            label: `${Number(amountNgn || 0).toLocaleString()} NGN`,
            usdcAmount,
            feeUsdc,
            totalUsdc,
          }
        : null)

  const clearOrder = () => {
    setReference('')
    setDepositAddress('')
    setDepositAmount(null)
    setTreasuryAddress('')
    setStatusText('')
    setOrderSummary(null)
    setRedemption(null)
  }

  const switchMode = (next: Mode) => {
    if (next === mode || orderActive || busy) return
    setMode(next)
    setSelectedPlanId('')
    setSelectedProductId('')
    setSelectedPackageId('')
    setMeterNumber('')
    setPlans([])
    setPlansError('')
    setMsg(null)
    if (step !== 'idle') {
      clearOrder()
      setStep('idle')
    }
    if (next === 'data' && network && network !== 'Airtel') {
      setNetwork('')
    }
    if (isCatalogMode(next)) {
      setNetwork('')
      setPhone('')
    }
  }

  const createOrder = async () => {
    if (!token) return setMsg({ ok: false, text: 'Set up ZeroSpend first.' })
    if (mode === 'data') {
      if (!network || !phone || !selectedPlan || pin.length !== 4)
        return setMsg({ ok: false, text: 'Fill in all fields including your 4-digit PIN.' })
    } else if (mode === 'airtime') {
      if (!network || !phone || !amountNgn || pin.length !== 4)
        return setMsg({ ok: false, text: 'Fill in all fields including your 4-digit PIN.' })
      const n = Number(amountNgn)
      if (n <= 0) return setMsg({ ok: false, text: 'Amount must be greater than 0' })
      if (!totalUsdc) return setMsg({ ok: false, text: 'Invalid quote.' })
    } else if (mode === 'electricity') {
      if (!selectedCatalogProduct || !selectedCatalogPackage || !meterNumber.trim() || pin.length !== 4)
        return setMsg({ ok: false, text: 'Fill in all fields including your 4-digit PIN.' })
      if (!/^\d{5,15}$/.test(meterNumber.trim()))
        return setMsg({ ok: false, text: 'Enter a valid meter / account number.' })
    } else {
      if (!selectedCatalogProduct || !selectedCatalogPackage || pin.length !== 4)
        return setMsg({ ok: false, text: 'Choose a gift card and denomination, then enter your 4-digit PIN.' })
    }
    if (!address) return setMsg({ ok: false, text: 'Connect your Solana wallet.' })

    setBusy(true); setMsg(null)
    try {
      // Exchange PIN for 2FA token
      const authRes: any = await zerospendApi.authorize2FA(token, 'pin', pin)
      const tf = authRes?.twoFactorToken
      if (!tf) throw new Error('No 2FA token returned')

      let res: any
      if (mode === 'data') {
        res = await zerospendApi.dataInitialize(token, tf, {
          packageId: selectedPlan!.id,
          phone,
          network,
        })
      } else if (mode === 'airtime') {
        res = await zerospendApi.airtimeInitialize(token, tf, {
          type: 'airtime',
          amount: Number(amountNgn),
          phone,
          network,
        })
      } else if (mode === 'electricity') {
        res = await zerospendApi.electricityInitialize(token, tf, {
          productId: selectedCatalogProduct!.id,
          packageId: selectedCatalogPackage!.id,
          meterNumber: meterNumber.trim(),
        })
      } else {
        res = await zerospendApi.giftcardInitialize(token, tf, {
          productId: selectedCatalogProduct!.id,
          packageId: selectedCatalogPackage!.id,
        })
      }

      const fallbackNgn = mode === 'data'
        ? selectedPlan!.ngnAmount
        : mode === 'airtime'
          ? Number(amountNgn)
          : mode === 'electricity'
            ? (selectedCatalogPackage!.ngnAmount ?? 0)
            : 0
      const ngn = Number(res?.ngnAmount ?? res?.data?.ngnAmount ?? fallbackNgn)
      const bundle = res?.bundle || res?.data?.bundle || (mode === 'data'
        ? selectedPlan!.value
        : isCatalog ? selectedCatalogPackage!.label : undefined)

      setReference(res?.reference || res?.data?.reference || '')
      setDepositAddress(res?.deposit?.address || res?.data?.depositAddress || res?.data?.deposit?.address || '')
      setDepositAmount(res?.deposit?.amount ?? res?.data?.deposit?.amount ?? res?.data?.depositAmount ?? null)
      setTreasuryAddress(res?.treasury?.address || res?.data?.treasury?.address || '')

      const resUsdc = Number(res?.usdcAmount ?? res?.data?.usdcAmount)
      const resFee = Number(res?.feeUsdc ?? res?.data?.feeUsdc)
      const resTotal = Number(res?.totalUsdc ?? res?.data?.totalUsdc)
      if (Number.isFinite(resUsdc)) setUsdcAmount(resUsdc)
      if (Number.isFinite(resFee)) setFeeUsdc(resFee)
      if (Number.isFinite(resTotal)) setTotalUsdc(resTotal)

      setOrderSummary({
        type: mode,
        network: isCatalog ? selectedCatalogProduct!.name : network,
        phone: mode === 'electricity'
          ? meterNumber.trim()
          : isCatalog ? (account?.email || '') : phone,
        ngnAmount: Number.isFinite(ngn) ? ngn : 0,
        ...(bundle ? { bundle } : {}),
      })
      setStatusText('')
      setStep('pay')
    } catch (e: any) {
      setMsg({ ok: false, text: e?.body?.details?.data?.message || e?.body?.details?.message || e?.message || 'Could not create order' })
    } finally { setBusy(false) }
  }

  const payFromWallet = async () => {
    if (!address) return setMsg({ ok: false, text: 'Connect your Solana wallet.' })
    if (!depositAddress || !treasuryAddress || !totalUsdc) return setMsg({ ok: false, text: 'No payment addresses.' })
    setBusy(true); setMsg(null); setStep('verify')
    try {
      const connection = new Connection(RPC, 'confirmed')
      const owner = new PublicKey(address)
      const transfers: SplTransfer[] = [
        { mint: USDC_MINT, recipient: depositAddress, amountRaw: Math.round((depositAmount ?? usdcAmount ?? 0) * 1e6) },
      ]
      if ((feeUsdc ?? 0) > 0) {
        transfers.push({ mint: USDC_MINT, recipient: treasuryAddress, amountRaw: Math.round((feeUsdc ?? 0) * 1e6) })
      }

      const missingAtas = await countMissingDestinationAtas(connection, transfers)
      const solBalance = await connection.getBalance(owner).catch(() => 0)
      const neededLamports = 5000 + missingAtas * ATA_RENT_LAMPORTS

      if (solBalance < neededLamports) {
        // No SOL for gas — Kora covers the network fee, paid in USDC.
        await sendGaslessTransfers({ connection, owner, transfers, signTransaction: signSolanaTransaction })
      } else {
        const tx = new Transaction()
        for (const ix of await buildSplTransferInstructions(connection, owner, owner, transfers)) tx.add(ix)
        tx.feePayer = owner
        tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash
        const signed = await signSolanaTransaction(tx)
        const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true })
        await connection.confirmTransaction(sig, 'confirmed')
      }

      setBusy(false)
      pollStatus()
    } catch (e: any) {
      setStep('pay')
      setMsg({ ok: false, text: e?.message || 'Send failed' })
      setBusy(false)
    }
  }

  const pollStatus = () => {
    if (!reference) return
    setBusy(true)
    let done = false
    const activeMode: Mode = orderSummary?.type || mode
    const loop = async () => {
      for (let i = 0; i < 30 && !done; i++) {
        await new Promise(r => setTimeout(r, 2000))
        try {
          const s: any = activeMode === 'data'
            ? await zerospendApi.dataStatus(reference, token ?? undefined)
            : activeMode === 'airtime'
              ? await zerospendApi.airtimeStatus(reference, token ?? undefined)
              : activeMode === 'electricity'
                ? await zerospendApi.electricityStatus(reference, token ?? undefined)
                : await zerospendApi.giftcardStatus(reference, token ?? undefined)
          const label =
            s?.status === 'pending'
              ? (s?.bitrefillStatus === 'delivered'
                ? 'delivered — confirming fee'
                : s?.bitrefillStatus || 'pending')
              : s?.status || 'pending'
          setStatusText(label)
          if (s?.status === 'completed') {
            done = true
            setRedemption(s?.redemption || null)
            setStep('done')
            setMsg(null)
            break
          }
          if (/failed|error|expired/i.test(s?.status || '')) {
            done = true
            clearOrder()
            setStep('idle')
            setMsg({ ok: false, text: 'Delivery failed. Please start a new order.' })
            break
          }
        } catch { /* keep polling */ }
      }
      if (!done) setStatusText('Still verifying — check Transactions page.')
      setBusy(false)
    }
    loop()
  }

  const reset = () => {
    setStep('idle'); setNetwork(''); setPhone(''); setPin(''); setAmountNgn('')
    setUsdcAmount(null); setFeeUsdc(null); setTotalUsdc(null)
    setSelectedPlanId('')
    setSelectedProductId(''); setSelectedPackageId(''); setMeterNumber('')
    setCopiedCode(false)
    clearOrder()
    setMsg(null)
  }

  const isValidPhone = /^(\+234|0)[789][01]\d{8}$/.test(phone)
  const isValidMeter = /^\d{5,15}$/.test(meterNumber.trim())
  const minAmount = NETWORKS.find(n => n.value === network)?.min || '₦5'
  const orderActive = step === 'pay' || step === 'verify'
  const formValid = isCatalog
    ? !!(selectedCatalogProduct && selectedCatalogPackage && address && pin.length === 4 && (mode !== 'electricity' || isValidMeter))
    : mode === 'data'
      ? !!(network && phone && isValidPhone && selectedPlan && address && pin.length === 4)
      : !!(network && phone && amountNgn && isValidPhone && totalUsdc && address && pin.length === 4)
  const payableAmount = Number(depositAmount ?? usdcAmount ?? 0)
  const feeAmount = feeUsdc ?? 0
  const availableNetworks = mode === 'data'
    ? NETWORKS.filter((n) => n.value === 'Airtel')
    : NETWORKS
  const summaryLine = orderSummary
    ? (orderSummary.type === 'data'
        ? `${orderSummary.network} · ${formatBundle(orderSummary.bundle || '')} · ${orderSummary.phone}`
        : orderSummary.type === 'airtime'
          ? `₦${orderSummary.ngnAmount.toLocaleString()} ${orderSummary.network} · ${orderSummary.phone}`
          : orderSummary.type === 'electricity'
            ? `${orderSummary.network} · ${orderSummary.bundle || ''} · Meter ${orderSummary.phone}`
            : `${orderSummary.network} · ${orderSummary.bundle || ''}`)
    : ''

  return (
    <main className="w-full px-6 py-6">
      <div className="max-w-5xl mx-auto">
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-black tracking-tight">
            Bill Payment
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {mode === 'data'
              ? 'Buy mobile data bundles with USDC from your wallet.'
              : mode === 'airtime'
                ? 'Top up any Nigerian number with USDC from your wallet.'
                : mode === 'electricity'
                  ? 'Pay Nigerian electricity bills with USDC from your wallet.'
                  : mode === 'gaming'
                    ? 'Buy gaming gift cards with USDC from your wallet.'
                    : mode === 'ai'
                      ? 'Buy AI gift cards with USDC from your wallet.'
                      : 'Buy entertainment gift cards with USDC from your wallet.'}
          </p>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start gap-5">
          {/* Bill Payment tabs: left rail on desktop, horizontal on mobile */}
          <div className="flex flex-wrap lg:flex-col items-center lg:items-stretch gap-1.5 rounded-lg border border-gray-200 bg-white p-1 w-full lg:w-44 shrink-0">
            {MODE_TABS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => switchMode(m.id)}
                disabled={orderActive || busy}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed lg:w-full lg:text-left ${
                  mode === m.id ? 'bg-green-800 text-white' : 'text-gray-600 hover:text-black'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-w-0">
        {/* Order form — always visible */}
        <section className={isCatalog ? undefined : 'bg-white border border-gray-200 rounded-xl p-5 sm:p-6'}>
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-semibold text-black">
              {isCatalog
                ? (mode === 'electricity' ? 'Electricity details' : 'Gift card details')
                : mode === 'data' ? 'Data details' : 'Order details'}
            </h2>
            <span className="text-[11px] font-medium text-gray-400">
              {mode === 'gaming' || mode === 'ai' || mode === 'entertainment'
                ? 'Gift cards paid in USDC'
                : `1 USDC = ₦${NGN_RATE.toLocaleString()}`}
            </span>
          </div>

          {isCatalog ? (
            <>
              {catalogLoading && (
                <div className="flex items-center gap-2 text-xs text-gray-500 py-6">
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-gray-200 border-t-green-700 animate-spin" />
                  Loading {mode === 'electricity' ? 'electricity providers' : 'gift cards'}…
                </div>
              )}
              {!catalogLoading && catalogError && (
                <div className="mb-5 flex items-start gap-2.5 rounded-lg bg-amber-50 border border-amber-200 p-3.5">
                  <Info className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <p className="text-xs text-amber-800 leading-relaxed">{catalogError}</p>
                </div>
              )}
              {!catalogLoading && !catalogError && catalog.length === 0 && (
                <p className="text-xs text-gray-400 mb-5">No products available right now.</p>
              )}
              {!catalogLoading && !catalogError && catalog.length > 0 && !selectedCatalogProduct && (
                <div className="mb-5">
                  <label className="block text-xs font-medium text-gray-500 mb-1.5">
                    {mode === 'electricity' ? 'Electricity provider' : 'Gift card'}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {catalog.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={orderActive}
                        onClick={() => { setSelectedProductId(p.id); setSelectedPackageId('') }}
                        className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 text-left transition-colors hover:border-gray-300 hover:bg-gray-50 disabled:opacity-70"
                      >
                        <img src={p.image} alt={p.name} className="h-14 w-24 rounded-md object-cover bg-gray-50 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-black truncate">{p.name}</p>
                          <p className="text-[11px] text-gray-500 mt-0.5">
                            {p.currency === 'NGN' ? `${p.packages.length} amounts` : `${p.packages.length} denominations`}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!catalogLoading && !catalogError && selectedCatalogProduct && (
                <div className="mb-5 space-y-4">
                  <div className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <img src={selectedCatalogProduct.image} alt={selectedCatalogProduct.name} className="h-14 w-24 rounded-md object-cover bg-white shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-black truncate">{selectedCatalogProduct.name}</p>
                      <p className="text-[11px] text-gray-500 mt-0.5">Gift card details</p>
                    </div>
                    <button
                      type="button"
                      disabled={orderActive}
                      onClick={() => { setSelectedProductId(''); setSelectedPackageId(''); setMeterNumber('') }}
                      className="text-xs font-medium text-green-700 hover:text-green-600 disabled:opacity-60"
                    >
                      Change
                    </button>
                  </div>

                  {mode === 'electricity' && (
                    <div>
                      <label className="block text-xs font-medium text-gray-500 mb-1.5">Meter / Account number</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={meterNumber}
                        disabled={orderActive}
                        onChange={e => setMeterNumber(e.target.value.replace(/\D/g, ''))}
                        placeholder="e.g. 08123456789 or meter number"
                        maxLength={15}
                        className={`${inputCls} ${isValidMeter ? 'border-green-500 focus:border-green-600' : ''}`}
                      />
                      <p className="text-[11px] text-gray-400 mt-1.5">Enter the prepaid meter or account number for this provider.</p>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1.5">
                      {mode === 'electricity' ? 'Amount' : 'Denomination'}
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {selectedCatalogProduct.packages.map((pkg) => {
                        const selected = selectedPackageId === pkg.id
                        return (
                          <button
                            key={pkg.id}
                            type="button"
                            disabled={orderActive}
                            onClick={() => setSelectedPackageId(pkg.id)}
                            className={`flex flex-col items-start gap-0.5 px-3 py-2.5 rounded-lg border bg-white text-left transition-colors disabled:opacity-70 ${
                              selected ? 'border-green-700 ring-1 ring-green-700' : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                            }`}
                          >
                            <span className="text-sm font-semibold text-black">{pkg.label}</span>
                            <span className="text-[11px] text-gray-500">
                              {pkg.usdcAmount.toFixed(2)} USDC · fee {pkg.feeUsdc.toFixed(2)}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1.5">
                      Selected {mode === 'electricity' ? 'amount' : 'denomination'}
                    </label>
                    <div className="w-full px-3.5 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-sm text-black truncate">
                      {selectedCatalogPackage
                        ? `${selectedCatalogPackage.label} · ${selectedCatalogPackage.usdcAmount.toFixed(2)} USDC`
                        : 'Choose an option above'}
                    </div>
                    {mode !== 'electricity' && (
                      <p className="text-[11px] text-gray-400 mt-1.5">Gift card code is shown here and emailed to your account email after delivery.</p>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <label className="block text-xs font-medium text-gray-500 mb-1.5">Network</label>
          <div className={`grid gap-2.5 mb-5 ${mode === 'data' ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
            {availableNetworks.map(n => (
              <button
                key={n.value}
                type="button"
                disabled={orderActive}
                onClick={() => setNetwork(n.value)}
                className={`flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-lg border bg-white transition-colors disabled:opacity-70 ${
                  network === n.value
                    ? 'border-green-700 ring-1 ring-green-700'
                    : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                }`}
              >
                <img src={n.logo} alt={n.label} className="h-9 w-auto max-w-[88px] object-contain" />
                <span className="text-[10px] text-gray-500">Min {n.min}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1.5">Phone number</label>
              <input
                type="tel"
                inputMode="numeric"
                value={phone}
                disabled={orderActive}
                onChange={e => setPhone(e.target.value.replace(/\D/g, ''))}
                placeholder="08031234567"
                maxLength={11}
                className={`${inputCls} ${isValidPhone ? 'border-green-500 focus:border-green-600' : ''}`}
              />
              <p className="text-[11px] text-gray-400 mt-1.5">Nigerian number, e.g. 0803…</p>
            </div>
            {mode === 'airtime' ? (
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Amount (NGN)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={amountNgn}
                  disabled={orderActive}
                  onChange={e => setAmountNgn(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="e.g. 500"
                  className={inputCls}
                />
                <p className="text-[11px] text-gray-400 mt-1.5">Minimum {minAmount} airtime</p>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Selected bundle</label>
                <div className="w-full px-3.5 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-sm text-black truncate">
                  {selectedPlan ? `${formatBundle(selectedPlan.value)} · ₦${selectedPlan.ngnAmount.toLocaleString()}` : 'Choose a bundle below'}
                </div>
                <p className="text-[11px] text-gray-400 mt-1.5">Airtel data bundles</p>
              </div>
            )}
          </div>

          {mode === 'data' && (
            <div className="mb-5">
              <label className="block text-xs font-medium text-gray-500 mb-1.5">Data bundle</label>
              {!network && (
                <p className="text-xs text-gray-400">Select Airtel above to see available data bundles.</p>
              )}
              {network && plansLoading && (
                <div className="flex items-center gap-2 text-xs text-gray-500 py-3">
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-gray-200 border-t-green-700 animate-spin" />
                  Loading bundles…
                </div>
              )}
              {network && !plansLoading && plansError && (
                <div className="flex items-start gap-2.5 rounded-lg bg-amber-50 border border-amber-200 p-3.5">
                  <Info className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <p className="text-xs text-amber-800 leading-relaxed">{plansError}</p>
                </div>
              )}
              {network && !plansLoading && !plansError && plans.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {plans.map((plan) => {
                    const selected = selectedPlanId === plan.id
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        disabled={orderActive}
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`flex flex-col items-start gap-0.5 px-3 py-2.5 rounded-lg border bg-white text-left transition-colors disabled:opacity-70 ${
                          selected
                            ? 'border-green-700 ring-1 ring-green-700'
                            : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        <span className="text-sm font-semibold text-black">{formatBundle(plan.value)}</span>
                        <span className="text-[11px] text-gray-500">
                          ₦{plan.ngnAmount.toLocaleString()} · {plan.usdcAmount.toFixed(2)} USDC
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}
            </>
          )}

          <div className="mb-5">
            <label className="block text-xs font-medium text-gray-500 mb-1.5">ZeroSpend PIN</label>
            <div className="relative">
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                disabled={orderActive}
                onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                maxLength={4}
                className={`${inputCls} pr-10`}
              />
              <ShieldCheck className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
            <p className="text-[11px] text-gray-400 mt-1.5">Authorizes this purchase via your 2FA PIN</p>
          </div>

          {preview && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-2 mb-5">
              <div className="flex justify-between items-center text-sm">
                <span className="text-gray-600">
                  {isCatalog ? (mode === 'electricity' ? 'Bill' : 'Gift card') : mode === 'data' ? 'Bundle' : 'Airtime'}
                </span>
                <span className="font-medium text-black">{preview.label}</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-gray-600">USDC needed</span>
                <span className="font-medium text-black">{preview.usdcAmount.toFixed(4)} USDC</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-gray-600">ZeroSpend fee (10%)</span>
                <span className="font-medium text-gray-600">+{preview.feeUsdc.toFixed(4)} USDC</span>
              </div>
              <div className="flex justify-between items-center border-t border-gray-200 pt-2 text-sm">
                <span className="font-semibold text-black">Total to pay</span>
                <span className="font-semibold text-green-700">{preview.totalUsdc.toFixed(4)} USDC</span>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={createOrder}
            disabled={busy || !formValid || orderActive}
            className={primaryBtnCls}
          >
            {busy && step === 'idle'
              ? 'Creating order…'
              : step === 'pay'
                ? 'Complete payment'
                : step === 'verify'
                  ? 'Verifying below…'
                  : mode === 'data' ? 'Buy Data' : mode === 'airtime' ? 'Buy Airtime' : mode === 'electricity' ? 'Pay Electricity' : 'Buy Gift Card'}
          </button>

          {!address && (
            <div className="mt-4 p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-3">
              <Info className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
              <p className="text-xs text-amber-800 leading-relaxed">Connect your Privy Solana wallet to pay.</p>
            </div>
          )}
        </section>

        {msg && step !== 'pay' && (
          <div className={`mt-4 px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2 border ${
            msg.ok
              ? 'bg-green-50 text-green-700 border-green-200'
              : 'bg-red-50 text-red-600 border-red-200'
          }`}>
            {msg.ok ? <CheckCircle2 size={16} className="shrink-0" /> : <AlertCircle size={16} className="shrink-0" />}
            {msg.text}
          </div>
        )}

        {step === 'verify' && (
          <section className="mt-4 bg-white border border-gray-200 rounded-xl p-5 sm:p-6" aria-live="polite">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full bg-green-50 flex items-center justify-center shrink-0">
                <Clock size={20} className="text-green-700 animate-spin" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-sm font-semibold text-black">
                  {orderSummary?.type === 'data' ? 'Verifying data delivery…' : 'Verifying delivery…'}
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                  We're confirming your{' '}
                  <img
                    src={usdcLogo}
                    alt="USDC"
                    title="USDC"
                    className="inline-block h-4 w-4 align-[-3px] mx-0.5"
                  />{' '}
                  payment and delivery.
                </p>
                <div className="mt-3 inline-flex items-center gap-2 rounded-lg bg-gray-50 border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  {statusText || 'checking…'}
                </div>
                {summaryLine && (
                  <p className="text-xs text-gray-400 mt-2">{summaryLine}</p>
                )}
              </div>
            </div>
            {!busy && (
              <div className="flex gap-2 mt-4">
                <button type="button" onClick={pollStatus} disabled={!reference} className={`${primaryBtnCls} flex-1`}>
                  Check status
                </button>
                <button type="button" onClick={reset} className={`${secondaryBtnCls} flex-1`}>
                  Start over
                </button>
              </div>
            )}
          </section>
        )}

        {step === 'done' && (
          <section className="mt-4 bg-white border border-green-200 rounded-xl p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full bg-green-50 flex items-center justify-center shrink-0">
                <CheckCircle2 size={20} className="text-green-600" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-sm font-semibold text-black">
                  {orderSummary?.type === 'data'
                    ? 'Data delivered'
                    : orderSummary?.type === 'airtime'
                      ? 'Airtime delivered'
                      : orderSummary?.type === 'electricity'
                        ? 'Electricity bill paid'
                        : 'Gift card delivered'}
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                  {orderSummary?.type === 'data'
                    ? `${orderSummary.phone} received ${formatBundle(orderSummary.bundle || '')} data on ${orderSummary.network}.`
                    : orderSummary?.type === 'airtime'
                      ? `${orderSummary?.phone || phone} received ₦${(orderSummary?.ngnAmount ?? Number(amountNgn || 0)).toLocaleString()} ${orderSummary?.network || network} airtime.`
                      : orderSummary?.type === 'electricity'
                        ? `${orderSummary.network} · ${orderSummary.bundle || ''} · meter ${orderSummary.phone} paid successfully.`
                        : `${orderSummary?.network || ''} · ${orderSummary?.bundle || ''} delivered.`}
                </p>
                {reference && <p className="text-[11px] font-mono text-gray-400 mt-1">Ref {reference}</p>}
              </div>
            </div>
            {redemption && (redemption.code || redemption.pin || redemption.instructions || redemption.link) && (
              <div className="mt-4 rounded-xl border border-green-100 bg-green-50 p-4">
                <p className="text-[11px] font-medium uppercase tracking-wider text-green-800">
                  {redemption.code || redemption.pin ? 'Gift card code' : 'Gift card redemption'}
                </p>
                {(redemption.code || redemption.pin) && (
                  <div className="mt-1 flex items-center gap-2">
                    <code className="flex-1 break-all font-mono text-sm font-semibold text-black">
                      {redemption.code || redemption.pin}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        const value = String(redemption.code || redemption.pin)
                        navigator.clipboard.writeText(value)
                          .then(() => { setCopiedCode(true); setTimeout(() => setCopiedCode(false), 1500) })
                          .catch(() => {})
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-green-200 bg-white px-2.5 py-1.5 text-xs font-medium text-green-800 hover:bg-green-100"
                    >
                      {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                      {copiedCode ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
                {redemption.pin && redemption.code && (
                  <p className="mt-1 text-xs text-green-700">PIN: {redemption.pin}</p>
                )}
                {redemption.instructions && (
                  <p className="mt-2 text-xs text-green-700 leading-relaxed whitespace-pre-line">{redemption.instructions}</p>
                )}
                {redemption.link && (
                  <a
                    href={redemption.link}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block text-xs font-medium text-green-800 underline"
                  >
                    Open redemption link
                  </a>
                )}
              </div>
            )}
            <button type="button" onClick={reset} className={`${primaryBtnCls} mt-4`}>
              Buy again
            </button>
          </section>
        )}
          </div>
        </div>
      </div>

      {step === 'pay' && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pay-modal-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <h2 id="pay-modal-title" className="text-base font-semibold text-black">
                Complete payment
              </h2>
              <button
                type="button"
                onClick={reset}
                disabled={busy}
                aria-label="Cancel payment"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 sm:p-6">
              {summaryLine && (
                <p className="text-sm text-gray-600">{summaryLine}</p>
              )}

              <div className="mt-4 space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-600">
                    {orderSummary?.type === 'data'
                      ? 'Data bundle'
                      : orderSummary?.type === 'airtime'
                        ? 'Airtime'
                        : orderSummary?.type === 'electricity'
                          ? 'Electricity'
                          : 'Gift card'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-black tabular-nums">
                    {payableAmount.toFixed(4)}
                    <img src={usdcLogo} alt="USDC" title="USDC" className="h-4 w-4 shrink-0" />
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-600">ZeroSpend fee</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-gray-600 tabular-nums">
                    {feeAmount.toFixed(4)}
                    <img src={usdcLogo} alt="USDC" title="USDC" className="h-4 w-4 shrink-0" />
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-gray-200 pt-2 text-sm">
                  <span className="font-semibold text-black">Total to pay</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-green-700 tabular-nums">
                    {(payableAmount + feeAmount).toFixed(4)}
                    <img src={usdcLogo} alt="USDC" title="USDC" className="h-4 w-4 shrink-0" />
                  </span>
                </div>
              </div>

              {msg && !msg.ok && (
                <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-600">
                  <AlertCircle size={16} className="shrink-0" />
                  {msg.text}
                </div>
              )}

              <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-gray-500">
                <ShieldCheck size={15} className="mt-0.5 shrink-0 text-green-700" />
                Payment is sent automatically from your connected Solana wallet.
              </p>

              <button
                type="button"
                onClick={payFromWallet}
                disabled={busy || !depositAddress || !treasuryAddress}
                className={`${primaryBtnCls} mt-5`}
              >
                {busy ? (
                  <span className="inline-flex items-center justify-center gap-1.5">
                    Sending
                    <img src={usdcLogo} alt="USDC" title="USDC" className="h-4 w-4 shrink-0" />
                    …
                  </span>
                ) : 'Pay from Wallet'}
              </button>
              <button type="button" onClick={reset} disabled={busy} className={`${secondaryBtnCls} mt-2`}>
                Cancel order
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
