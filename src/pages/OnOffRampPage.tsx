import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { useSearchParams } from 'react-router-dom'
import { Connection, PublicKey, Transaction } from '@solana/web3.js'
import { AlertCircle, ArrowDownLeft, ArrowUpRight, Check, CheckCircle2, ChevronDown, Clock3, Copy, Info, RefreshCw, Search, ShieldCheck, Wallet } from 'lucide-react'
import { mapPrivyUser, isSolanaAddress, usePrivyChains } from '../lib/privy.tsx'
import { useAuth } from '../contexts/AuthContext'
import { zerospendApi } from '../services/zerospend'
import { solanaApi } from '../services/solana'
import { env } from '../lib/env'
import { ATA_RENT_LAMPORTS, buildSplTransferInstructions, countMissingDestinationAtas, type SplTransfer } from '../lib/solanaTransfers'
import { sendGaslessTransfers } from '../lib/kora'
import StablecoinLogo from '../components/StablecoinLogo'

const RPC = env.rpcFastUrl
const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
const MIN_NGN = 1800
const FEE_RATE = 0.01
const BASE_TX_FEE_LAMPORTS = 5000

type Mode = 'buy' | 'sell'
type Asset = 'USDC' | 'USDT'
type BankOption = { name: string; code: string; isVa?: boolean }
type Quote = { rate: number; receive: number; providerFee?: number; providerFeeCurrency?: string }
type ActiveOrder = {
  reference: string
  mode: Mode
  asset: Asset
  amount: number
  receiveAmount: number
  feeAmount: number
  feeAsset: Asset
  koraFeeAmount?: number
  treasuryAddress: string
  depositAddress?: string
  depositAccount?: { bankName: string; accountName: string; accountNumber: string; bankCode: string }
  accountNumber?: string
  bankName?: string
  status: string
  rawStatus?: string | null
  treasuryStatus?: string | null
  feePaymentPending?: boolean
  feeSignature?: string
  paymentSent: boolean
  receivingAddress: string
  startingTokenBalance?: number
  deliveryDetected?: boolean
}

const inputCls = 'w-full rounded-lg border border-gray-200 bg-white px-3.5 py-3 text-sm text-gray-900 placeholder:text-gray-400 transition focus:border-green-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-700/30 disabled:bg-white disabled:text-gray-500'
const buttonCls = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-green-800 px-4 py-3 text-sm font-semibold text-white transition hover:bg-green-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500'
const secondaryButtonCls = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 disabled:opacity-60'
function unwrap(value: any) {
  return value?.data?.data ?? value?.data ?? value ?? {}
}

function parseQuote(value: any, mode: Mode, amount: number): Quote | null {
  const data = unwrap(value)
  const rate = Number(data?.rate ?? data?.exchange_rate ?? 0)
  const directReceive = Number(data?.destination?.amount ?? data?.receive_amount ?? data?.amount_received ?? data?.to_amount ?? 0)
  const receive = directReceive > 0
    ? directReceive
    : rate > 0
      ? (mode === 'buy' ? amount / rate : amount * rate)
      : 0
  if (!(receive > 0)) return null
  return {
    rate: rate > 0 ? rate : (mode === 'buy' ? amount / receive : receive / amount),
    receive,
    providerFee: Number(data?.fee?.amount ?? data?.developer_fee?.amount ?? 0) || undefined,
    providerFeeCurrency: data?.fee?.currency ?? data?.developer_fee?.currency ?? undefined,
  }
}

function formatNgn(amount: number) {
  return `₦${Number(amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatToken(amount: number, asset: string) {
  return `${Number(amount || 0).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${asset}`
}

function normalizeInstitutionName(value: string) {
  return value.toLowerCase()
    .replace(/\b(plc|limited|ltd|microfinance|mfb|bank)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function sameInstitution(left: string, right: string) {
  const a = normalizeInstitutionName(left)
  const b = normalizeInstitutionName(right)
  if (a === b) return true
  // Flipeet may retain Amucha MFB while Bitnob names the VA bank Nombank.
  return (['nombank', 'nomba'].includes(a) && b === 'amucha') ||
    (['nombank', 'nomba'].includes(b) && a === 'amucha')
}

function statusLabel(status: string) {
  const value = String(status || 'pending').toLowerCase()
  if (/success|complete|succeed|confirm|paid/.test(value)) return 'Succeeded'
  if (/fail|expire|cancel|reverse/.test(value)) return 'Failed'
  if (/process/.test(value)) return 'Processing'
  return 'Waiting for payment'
}

function isFailedOrderStatus(status: string) {
  return /fail|expire|cancel|reverse|reject/i.test(String(status || ''))
}

function hasUnpaidOnrampFee(order: ActiveOrder) {
  return order.mode === 'buy' && order.feeAmount > 0 && order.treasuryStatus !== 'received' &&
    (Boolean(order.deliveryDetected) || /success|complete|succeed|confirm|paid/i.test(order.status))
}

function tokenMint(asset: Asset) {
  return asset === 'USDC' ? env.solanaUsdcMint : USDT_MINT
}

async function readTokenBalance(address: string, mint: string) {
  const balance = await solanaApi.getTokenBalance(address, mint)
  if (balance === null) throw new Error('Solana balance is temporarily unavailable.')
  return balance
}

export default function OnOffRampPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { token, account, isAuthenticated } = useAuth()
  const { user: realPrivyUser } = usePrivy()
  const { signSolanaTransaction } = usePrivyChains()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const walletAddress = isSolanaAddress(privyUser?.walletAddress)
    ? privyUser!.walletAddress!
    : isSolanaAddress(account?.walletAddress) ? account!.walletAddress! : ''

  const [mode, setMode] = useState<Mode>(() => searchParams.get('mode') === 'sell' ? 'sell' : 'buy')
  const [asset, setAsset] = useState<Asset>('USDC')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [quote, setQuote] = useState<Quote | null>(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [quoteError, setQuoteError] = useState('')
  const [balanceNgn, setBalanceNgn] = useState<number | null>(null)
  const [tokenBalances, setTokenBalances] = useState<Record<Asset, number | null>>({ USDC: null, USDT: null })
  const [balanceLoading, setBalanceLoading] = useState(false)
  const [balanceError, setBalanceError] = useState('')
  const [vaCopied, setVaCopied] = useState(false)
  const [banks, setBanks] = useState<Array<{ name: string; code: string }>>([])
  const [banksLoading, setBanksLoading] = useState(true)
  const [banksError, setBanksError] = useState('')
  const [bankPickerOpen, setBankPickerOpen] = useState(false)
  const [bankSearch, setBankSearch] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [bankCode, setBankCode] = useState('')
  const [accountName, setAccountName] = useState('')
  const [resolving, setResolving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [activeOrder, setActiveOrder] = useState<ActiveOrder | null>(null)
  const [storageWallet, setStorageWallet] = useState('')
  const [feeBusyRef, setFeeBusyRef] = useState('')
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [cooldownNow, setCooldownNow] = useState(Date.now())

  useEffect(() => {
    if (!walletAddress) return
    const key = `zs:ramp:cooldown:${walletAddress}`
    const savedUntil = Number(localStorage.getItem(key) || 0)
    if (savedUntil > Date.now()) setCooldownUntil(savedUntil)
    else localStorage.removeItem(key)
    const timer = window.setInterval(() => setCooldownNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [walletAddress])

  const numericAmount = Number(amount)
  const feeAmount = quote ? Math.round((mode === 'buy' ? quote.receive : numericAmount) * FEE_RATE * 1e6) / 1e6 : 0
  const sellTotal = mode === 'sell' ? Math.round((numericAmount + feeAmount) * 1e6) / 1e6 : 0
  const userVa = account?.bitnobVirtualAccount || account?.virtualAccount
  const vaBankMatch = userVa?.bank_name
    ? banks.find((bank) => sameInstitution(bank.name, userVa.bank_name)) ||
      banks.find((bank) => normalizeInstitutionName(bank.name).startsWith(normalizeInstitutionName(userVa.bank_name)) || normalizeInstitutionName(userVa.bank_name).startsWith(normalizeInstitutionName(bank.name)))
    : undefined
  const vaBankOption = userVa?.account_number
    ? { name: `My ZeroSpend VA · ${userVa.bank_name || 'Bitnob'}`, code: vaBankMatch?.code || userVa.bank_code || '', isVa: true }
    : null
  const isVaBankSelected = Boolean(vaBankOption && accountNumber === userVa?.account_number && (!vaBankOption.code || bankCode === vaBankOption.code))
  const selectedBank = isVaBankSelected ? vaBankOption : banks.find((bank) => bank.code === bankCode)
  const bankOptions: BankOption[] = [
    ...(vaBankOption ? [vaBankOption] : []),
    ...banks.filter((bank) => !vaBankOption?.code || bank.code !== vaBankOption.code).map((bank) => ({ ...bank, isVa: false })),
  ]
  const filteredBanks = bankOptions.filter((bank) => bank.name.toLowerCase().includes(bankSearch.trim().toLowerCase()))
  const sellMeetsMinimum = mode !== 'sell' || numericAmount >= 1
  const sellBalancesEnough = tokenBalances[asset] !== null && tokenBalances[asset]! >= numericAmount + feeAmount

  const refreshBalances = useCallback(async () => {
    if (!token) return
    setBalanceLoading(true)
    try {
      const tasks: Promise<any>[] = [zerospendApi.vaBalance(token).catch(() => null)]
      if (walletAddress) {
        tasks.push(Promise.all([
          readTokenBalance(walletAddress, env.solanaUsdcMint),
          readTokenBalance(walletAddress, USDT_MINT),
        ]).catch(() => null))
      }
      const [va, tokens] = await Promise.all(tasks)
      setBalanceNgn(va ? Number(va.available || 0) : null)
      if (tokens && Array.isArray(tokens)) setTokenBalances({ USDC: tokens[0], USDT: tokens[1] })
      setBalanceError(va && (!walletAddress || (tokens && Array.isArray(tokens)))
        ? ''
        : 'Could not refresh every balance. Tap Refresh to try again.')
    } finally {
      setBalanceLoading(false)
    }
  }, [token, walletAddress])

  const refreshWalletBalances = useCallback(() => {
    window.dispatchEvent(new Event('zs:balance-refresh'))
    void refreshBalances()
  }, [refreshBalances])

  useEffect(() => {
    if (!walletAddress) return
    let cancelled = false
    const restore = async () => {
      const key = `zs:ramp:active:${walletAddress}`
      let savedOrder: ActiveOrder | null = null
      try {
        const saved = localStorage.getItem(key)
        const parsed = saved ? JSON.parse(saved) as ActiveOrder : null
        if (parsed?.receivingAddress === walletAddress) savedOrder = parsed
      } catch { /* fall back to the server's saved transaction */ }

      if (savedOrder && token) {
        try {
          const status: any = unwrap(await zerospendApi.orderStatus(savedOrder.reference))
          if (status?.treasuryStatus === 'received') {
            savedOrder = null
            if (!cancelled) setNotice('Trade complete. Your fee has been confirmed.')
          } else if (isFailedOrderStatus(status?.status) && !(savedOrder.mode === 'buy' && savedOrder.deliveryDetected && Number(savedOrder.feeAmount) > 0)) {
            savedOrder = null
          } else {
            savedOrder = {
              ...savedOrder,
              status: String(status?.status || savedOrder.status),
              rawStatus: status?.rawStatus || savedOrder.rawStatus,
              treasuryStatus: status?.treasuryStatus || savedOrder.treasuryStatus,
              treasuryAddress: status?.treasury?.address || savedOrder.treasuryAddress,
              feeAmount: Number(status?.feeAmount ?? status?.feeUsdc ?? savedOrder.feeAmount),
              feeAsset: String(status?.feeAsset || savedOrder.feeAsset || savedOrder.asset).toUpperCase() === 'USDT' ? 'USDT' : 'USDC',
              feePaymentPending: savedOrder.feePaymentPending,
            }
          }
        } catch { /* keep the resumable snapshot if the status service is offline */ }
      }

      if (!savedOrder && token) {
        try {
          const rows = await zerospendApi.transactions(token, 30)
          const row = rows.find((item: any) => item.kind === 'onramp' && item.details?.receivingAddress === walletAddress &&
            item.details?.treasuryStatus !== 'received' &&
            Number(item.details?.feeAmount ?? item.details?.feeUsdc ?? 0) > 0 &&
            (/success|complete|succeed|confirm|paid/i.test(String(item.status || '')) || Boolean(item.details?.onchainDelivery?.signature))) as any
          if (row) {
            const details = row.details || {}
            savedOrder = {
              reference: row.reference,
              mode: 'buy',
              asset: String(row.asset || 'USDC').toUpperCase() === 'USDT' ? 'USDT' : 'USDC',
              amount: Number(row.amount || 0),
              receiveAmount: Number(details.stablecoinAmount || details.usdcAmount || details.assetAmount || 0),
              feeAmount: Number(details.feeAmount ?? details.feeUsdc ?? 0),
              feeAsset: String(details.feeAsset || row.asset || 'USDC').toUpperCase() === 'USDT' ? 'USDT' : 'USDC',
              treasuryAddress: String(details.treasuryAddress || ''),
              depositAccount: details.accountNumber ? {
                bankName: String(details.bankName || 'Flipeet'),
                accountName: String(details.accountName || 'Flipeet'),
                accountNumber: String(details.accountNumber),
                bankCode: String(details.bankCode || ''),
              } : undefined,
              status: String(row.status || 'pending'),
              rawStatus: row.rawStatus,
              treasuryStatus: details.treasuryStatus,
              paymentSent: Boolean(details.paymentSent) || /processing|successful|completed/i.test(String(row.status || '')),
              receivingAddress: walletAddress,
              startingTokenBalance: details.startingTokenBalance == null ? undefined : Number(details.startingTokenBalance),
              deliveryDetected: Boolean(details.onchainDelivery?.signature),
            }
          }
        } catch { /* the local resume snapshot remains available */ }
      }
      if (cancelled) return
      setActiveOrder(savedOrder)
      setStorageWallet(walletAddress)
    }
    void restore()
    return () => { cancelled = true }
  }, [walletAddress, token])

  useEffect(() => {
    if (!walletAddress || storageWallet !== walletAddress) return
    const key = `zs:ramp:active:${walletAddress}`
    try {
      if (activeOrder?.reference) {
        if (hasUnpaidOnrampFee(activeOrder)) {
          // Only a delivered buy with an outstanding fee can resume after leaving the page.
          const resumable = { ...activeOrder, accountNumber: undefined }
          localStorage.setItem(key, JSON.stringify(resumable))
        } else {
          localStorage.removeItem(key)
        }
      } else {
        localStorage.removeItem(key)
      }
    } catch { /* Trade tracking still works for this open page. */ }
  }, [activeOrder, storageWallet, walletAddress])

  useEffect(() => { void refreshBalances() }, [refreshBalances])

  useEffect(() => {
    const requestedMode = searchParams.get('mode')
    if ((requestedMode === 'buy' || requestedMode === 'sell') && requestedMode !== mode) switchMode(requestedMode)
    // Keep direct links such as /ramp?mode=sell in sync with the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const loadBanks = useCallback(async () => {
    setBanksLoading(true)
    setBanksError('')
    try {
      const rows: any[] = await zerospendApi.flipeetBanks()
      const seen = new Set<string>()
      setBanks((rows || []).map((row) => ({ name: String(row.name || ''), code: String(row.code || '') }))
        .filter((row) => row.name && row.code && !seen.has(row.code) && !!seen.add(row.code)))
    } catch (e: any) {
      setBanksError(e?.message || 'Could not load banks.')
    } finally {
      setBanksLoading(false)
    }
  }, [])

  useEffect(() => { void loadBanks() }, [loadBanks])

  useEffect(() => {
    if (mode !== 'sell' || banksLoading || bankCode || accountNumber) return
    const va = account?.bitnobVirtualAccount || account?.virtualAccount
    if (!va?.account_number || !va.bank_name) return
    const match = banks.find((bank) => sameInstitution(bank.name, va.bank_name)) ||
      banks.find((bank) => normalizeInstitutionName(bank.name).startsWith(normalizeInstitutionName(va.bank_name)) || normalizeInstitutionName(va.bank_name).startsWith(normalizeInstitutionName(bank.name))) ||
      banks.find((bank) => bank.code === va.bank_code)
    setBankCode(match?.code || va.bank_code || '')
    setAccountNumber(va.account_number)
    setAccountName('')
  }, [mode, banksLoading, banks, bankCode, accountNumber, account])

  useEffect(() => {
    if (mode !== 'sell' || !bankCode || !/^\d{10}$/.test(accountNumber)) {
      setAccountName('')
      setResolving(false)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setResolving(true)
      try {
        const result: any = await zerospendApi.flipeetResolveAccount(accountNumber, bankCode)
        if (!cancelled) setAccountName(String(result?.accountName || result?.account_name || ''))
      } catch {
        if (!cancelled) setAccountName('')
      } finally {
        if (!cancelled) setResolving(false)
      }
    }, 450)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [mode, accountNumber, bankCode, token])

  useEffect(() => {
    const value = Number(amount)
    if (!(value > 0) || (mode === 'buy' && value < MIN_NGN)) {
      setQuote(null)
      setQuoteError('')
      setQuoteLoading(false)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setQuoteLoading(true)
      setQuoteError('')
      const body = { asset: asset.toLowerCase(), network: 'solana', currency: 'NGN', country: 'NG', amount: value, channel: 'BANK' }
      try {
        const response = mode === 'buy'
          ? await zerospendApi.onrampQuote(body)
          : await zerospendApi.offrampQuote(body)
        if (!cancelled) {
          const next = parseQuote(response, mode, value)
          setQuote(next)
          if (!next) setQuoteError('The provider did not return a quote. Try again.')
        }
      } catch (e: any) {
        if (!cancelled) {
          setQuote(null)
          setQuoteError(e?.message || 'Could not get a live quote.')
        }
      } finally {
        if (!cancelled) setQuoteLoading(false)
      }
    }, 450)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [mode, asset, amount])

  useEffect(() => {
    if (!activeOrder?.reference) return
    let cancelled = false
    let timer: number | undefined
    const update = async () => {
      try {
        const status: any = unwrap(await zerospendApi.orderStatus(activeOrder.reference))
        if (cancelled) return
        const rawStatus = String(status?.status || activeOrder.status || 'pending').toLowerCase()
        let deliveryDetected = activeOrder.deliveryDetected || (
          activeOrder.mode !== 'buy' && /success|complete|paid|confirm/.test(rawStatus)
        )
        if (activeOrder.mode === 'buy' && !deliveryDetected && activeOrder.receivingAddress) {
          try {
            const balance = await readTokenBalance(activeOrder.receivingAddress, tokenMint(activeOrder.asset))
            // Use the order-time delta when the snapshot succeeded. If RPC was
            // unavailable at order creation, fall back to confirming the
            // expected amount is present in the receiving wallet.
            deliveryDetected = activeOrder.startingTokenBalance !== undefined
              ? balance - activeOrder.startingTokenBalance + 1e-9 >= activeOrder.receiveAmount * 0.95
              : balance + 1e-9 >= activeOrder.receiveAmount * 0.95
          } catch { /* provider status remains visible */ }
        }
        const feeReceived = status?.treasuryStatus === 'received'
        if (activeOrder.mode === 'buy' && deliveryDetected && feeReceived) {
          setActiveOrder((current) => current?.reference === activeOrder.reference ? null : current)
          setNotice('Trade complete. Your fee has been confirmed.')
          void refreshBalances()
          return
        }
        if (isFailedOrderStatus(rawStatus) && !(activeOrder.mode === 'buy' && deliveryDetected && activeOrder.feeAmount > 0)) {
          setActiveOrder((current) => current?.reference === activeOrder.reference ? null : current)
          void refreshBalances()
          return
        }
        setActiveOrder((current) => current?.reference === activeOrder.reference ? {
          ...current,
          status: rawStatus,
          rawStatus: status?.rawStatus || current.rawStatus,
          treasuryStatus: status?.treasuryStatus || current.treasuryStatus,
          treasuryAddress: status?.treasury?.address || current.treasuryAddress,
          feeAmount: Number(status?.feeAmount ?? status?.feeUsdc ?? current.feeAmount),
          feeAsset: String(status?.feeAsset || current.feeAsset || current.asset).toUpperCase() === 'USDT' ? 'USDT' : 'USDC',
          deliveryDetected,
          feePaymentPending: feeReceived ? false : current.feePaymentPending,
        } : current)
        if ((activeOrder.mode === 'buy' && deliveryDetected && (feeReceived || !(Number(status?.feeAmount ?? status?.feeUsdc ?? activeOrder.feeAmount) > 0))) ||
          /failed|expire|cancel/.test(rawStatus)) {
          void refreshBalances()
          return
        }
      } catch { /* keep last visible state and retry */ }
      if (!cancelled) timer = window.setTimeout(update, 5000)
    }
    void update()
    return () => { cancelled = true; if (timer) clearTimeout(timer) }
  }, [activeOrder?.reference])

  const switchMode = (next: Mode) => {
    if (busy) return
    setSearchParams({ mode: next }, { replace: true })
    setMode(next)
    setAmount('')
    setPin('')
    setQuote(null)
    setQuoteError('')
    setError('')
    setNotice('')
    setAccountName('')
  }

  const confirmTokenTransfer = async (
    owner: PublicKey,
    transfers: SplTransfer[],
    onGasFeeEstimate?: (feeAmount: number) => void,
    koraFeeRecipient?: string,
    koraFeeMint?: string,
  ) => {
    const connection = new Connection(RPC, 'confirmed')
    const missingAtas = await countMissingDestinationAtas(connection, transfers)
    const solBalance = await connection.getBalance(owner).catch(() => 0)
    const neededLamports = BASE_TX_FEE_LAMPORTS + missingAtas * ATA_RENT_LAMPORTS
    if (solBalance < neededLamports) {
      const result = await sendGaslessTransfers({
        connection,
        owner,
        transfers,
        signTransaction: signSolanaTransaction,
        onFeeEstimate: onGasFeeEstimate,
        koraFeeRecipient,
        koraFeeMint,
      })
      return { signature: result.signature, koraFeeAmount: result.gasFeeRaw / 1e6 }
    }
    const transaction = new Transaction()
    for (const instruction of await buildSplTransferInstructions(connection, owner, owner, transfers)) transaction.add(instruction)
    transaction.feePayer = owner
    transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash
    const signed = await signSolanaTransaction(transaction)
    const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true })
    await connection.confirmTransaction(signature, 'confirmed')
    return { signature, koraFeeAmount: 0 }
  }

  const sendOfframpTokens = async (order: ActiveOrder) => {
    if (!walletAddress || !order.depositAddress) throw new Error('The wallet or provider deposit address is missing.')
    const owner = new PublicKey(walletAddress)
    const transfers: SplTransfer[] = [{
      mint: tokenMint(order.asset), recipient: order.depositAddress, amountRaw: Math.round(order.amount * 1e6),
    }]
    if (order.feeAmount > 0 && order.treasuryAddress) {
      transfers.push({ mint: tokenMint(order.feeAsset), recipient: order.treasuryAddress, amountRaw: Math.round(order.feeAmount * 1e6) })
    }
    let koraFeeAmount: number | undefined
    const { signature } = await confirmTokenTransfer(owner, transfers, (estimatedFee) => {
      koraFeeAmount = estimatedFee
      setActiveOrder((current) => current?.reference === order.reference
        ? { ...current, koraFeeAmount: estimatedFee }
        : current)
    }, order.treasuryAddress, tokenMint(order.feeAsset))
    setNotice(`Sent ${formatToken(order.amount, order.asset)}. Tracking payout now.`)
    setActiveOrder({ ...order, koraFeeAmount, paymentSent: true, status: order.status || 'processing' })
    setTimeout(() => { void refreshBalances() }, 2500)
    return signature
  }

  const submitTrade = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (cooldownUntil > Date.now()) {
      setError(`Please wait ${Math.ceil((cooldownUntil - Date.now()) / 1000)} seconds before starting another buy or sell.`)
      return
    }
    if (!token || !isAuthenticated) return setError('Sign in to continue.')
    if (!walletAddress) return setError('Connect your Solana wallet to continue.')
    if (!quote) return setError('Wait for a live quote before continuing.')
    if (pin.length !== 4) return setError('Enter your 4-digit ZeroSpend PIN.')
    if (mode === 'buy') {
      if (numericAmount < MIN_NGN) return setError(`The minimum buy is ₦${MIN_NGN.toLocaleString()}.`)
      if (balanceNgn === null) return setError('We could not check your Naira balance. Refresh balances and try again.')
      if (balanceNgn < numericAmount) return setError(`Your Naira balance is ${formatNgn(balanceNgn)}. Add funds before buying.`)
    } else {
      if (!selectedBank || !accountName || !/^\d{10}$/.test(accountNumber)) return setError('Choose a bank and confirm the account name first.')
      if (numericAmount < 1) return setError(`The minimum sale is 1 ${asset}.`)
      const selectedBalance = tokenBalances[asset]
      if (selectedBalance === null) return setError('We could not check your token balance. Refresh balances and try again.')
      if (selectedBalance < numericAmount + feeAmount) return setError(`Your ${asset} balance is too low to complete this sale.`)
    }

    setBusy(true)
    let createdOrderReference: string | undefined
    try {
      if (mode === 'buy') {
        const freshBalance = await zerospendApi.vaBalance(token)
        const availableNgn = Number(freshBalance.available || 0)
        setBalanceNgn(availableNgn)
        if (availableNgn < numericAmount) throw new Error(`Your Naira balance is ${formatNgn(availableNgn)}. Add funds before buying.`)
      } else {
        const freshSelectedBalance = await readTokenBalance(walletAddress, tokenMint(asset))
        setTokenBalances((current) => ({ ...current, [asset]: freshSelectedBalance }))
        const enough = freshSelectedBalance >= numericAmount + feeAmount
        if (!enough) throw new Error('Your wallet balance is too low for the amount and fee. Add funds before selling.')
      }
      const { twoFactorToken } = await zerospendApi.authorize2FA(token, 'pin', pin)
      if (mode === 'buy') {
        let startingTokenBalance: number | undefined
        try { startingTokenBalance = await readTokenBalance(walletAddress, tokenMint(asset)) } catch { /* status remains available */ }
        const response: any = await zerospendApi.onrampInitialize(token, twoFactorToken, {
          amount: numericAmount,
          asset: asset.toLowerCase(), network: 'solana', currency: 'NGN', country: 'NG',
          beneficiary: { wallet_address: walletAddress },
          starting_token_balance: startingTokenBalance,
        })
        const data = unwrap(response)
        const deposit = data?.deposit || response?.deposit || {}
        const reference = data?.reference || response?.reference || ''
        const order: ActiveOrder = {
          reference,
          mode: 'buy',
          asset,
          amount: numericAmount,
          receiveAmount: Number(response?.stablecoinAmount ?? data?.stablecoinAmount ?? response?.usdcAmount ?? data?.usdcAmount ?? quote.receive),
          feeAmount: Number(response?.feeAmount ?? data?.feeAmount ?? response?.feeUsdc ?? data?.feeUsdc ?? feeAmount),
          feeAsset: String(response?.feeAsset ?? data?.feeAsset ?? asset).toUpperCase() === 'USDT' ? 'USDT' : 'USDC',
          treasuryAddress: response?.treasury?.address || data?.treasury?.address || '',
          depositAccount: {
            bankName: deposit.bank_name || 'Flipeet',
            accountName: deposit.account_name || 'Flipeet',
            accountNumber: String(deposit.account_number || ''),
            bankCode: String(deposit.bank_code || ''),
          },
          status: 'pending',
          paymentSent: false,
          receivingAddress: walletAddress,
          startingTokenBalance,
        }
        createdOrderReference = order.reference
        const nextAllowedAt = Date.now() + 30_000
        setCooldownUntil(nextAllowedAt)
        if (walletAddress) localStorage.setItem(`zs:ramp:cooldown:${walletAddress}`, String(nextAllowedAt))
        setActiveOrder(order)
        await zerospendApi.vaWithdraw(token, twoFactorToken, {
          amount: numericAmount,
          bankCode: order.depositAccount!.bankCode,
          accountNumber: order.depositAccount!.accountNumber,
          beneficiaryName: order.depositAccount!.accountName,
          paymentReason: reference || 'ZeroSpend on-ramp',
        })
        setActiveOrder({ ...order, paymentSent: true })
        setNotice(`Payment sent. We’ll track ${asset} delivery to your wallet below.`)
        setPin('')
        refreshWalletBalances()
        window.setTimeout(refreshWalletBalances, 2500)
        window.setTimeout(refreshWalletBalances, 7000)
      } else {
        const response: any = await zerospendApi.offrampInitialize(token, twoFactorToken, {
          amount: numericAmount,
          asset: asset.toLowerCase(), network: 'solana', currency: 'NGN', country: 'NG',
          beneficiary: {
            holder_type: 'INDIVIDUAL', holder_name: accountName,
            account_number: accountNumber, bank_code: bankCode,
          },
          channel: 'BANK', reason: 'OTHER', email: account?.email,
        })
        const data = unwrap(response)
        const deposit = data?.deposit || response?.deposit || {}
        const order: ActiveOrder = {
          reference: data?.reference || response?.reference || '',
          mode: 'sell',
          asset,
          amount: Number(deposit.amount || numericAmount),
          receiveAmount: quote.receive,
          feeAmount: Number(response?.feeAmount ?? data?.feeAmount ?? response?.feeUsdc ?? data?.feeUsdc ?? feeAmount),
          feeAsset: String(response?.feeAsset ?? data?.feeAsset ?? asset).toUpperCase() === 'USDT' ? 'USDT' : 'USDC',
          treasuryAddress: response?.treasury?.address || data?.treasury?.address || '',
          depositAddress: deposit.address || '',
          accountNumber: `••${accountNumber.slice(-4)}`,
          bankName: selectedBank?.name,
          status: 'pending',
          paymentSent: false,
          receivingAddress: walletAddress,
        }
        createdOrderReference = order.reference
        const nextAllowedAt = Date.now() + 30_000
        setCooldownUntil(nextAllowedAt)
        if (walletAddress) localStorage.setItem(`zs:ramp:cooldown:${walletAddress}`, String(nextAllowedAt))
        setActiveOrder(order)
        const selectedBalance = tokenBalances[asset] || 0
        if (selectedBalance < order.amount + order.feeAmount) {
          setError('Your balance changed before the order was created. Add funds, then retry the send below.')
        } else {
          await sendOfframpTokens(order)
        }
        setPin('')
      }
    } catch (e: any) {
      if (createdOrderReference) {
        setActiveOrder((current) => current?.reference === createdOrderReference ? null : current)
        if (walletAddress) localStorage.removeItem(`zs:ramp:active:${walletAddress}`)
      }
      setError(e?.message || 'Could not complete this trade. Your details are still here; check your balance and try again.')
    } finally {
      setBusy(false)
    }
  }

  const payOnrampFee = async (order: ActiveOrder) => {
    if (!walletAddress || !order.treasuryAddress || !(order.feeAmount > 0)) return
    setFeeBusyRef(order.reference)
    setError('')
    try {
      const current: any = unwrap(await zerospendApi.orderStatus(order.reference))
      if (current?.treasuryStatus === 'received') {
        setActiveOrder(null)
        setNotice('Trade complete. Your fee has already been confirmed.')
        return
      }
      const mint = tokenMint(order.feeAsset)
      const balance = await readTokenBalance(walletAddress, mint)
      if (balance < order.feeAmount) throw new Error(`Your ${order.feeAsset} balance is too low. You need ${formatToken(order.feeAmount, order.feeAsset)} for the fee.`)
      let koraFeeAmount: number | undefined
      const { signature } = await confirmTokenTransfer(new PublicKey(walletAddress), [{
        mint,
        recipient: order.treasuryAddress,
        amountRaw: Math.round(order.feeAmount * 1e6),
      }], (estimatedFee) => {
        koraFeeAmount = estimatedFee
        setActiveOrder((current) => current?.reference === order.reference
          ? { ...current, koraFeeAmount: estimatedFee }
          : current)
      }, order.treasuryAddress, mint)
      setActiveOrder((current) => current?.reference === order.reference
        ? { ...current, koraFeeAmount, feePaymentPending: true, feeSignature: signature }
        : current)
      setNotice('Finalizing your trade…')
    } catch (e: any) {
      setError(e?.message || 'Could not pay the fee. Check your balance and try again.')
    } finally {
      setFeeBusyRef('')
    }
  }

  const retrySellSend = async () => {
    if (!activeOrder || activeOrder.mode !== 'sell') return
    setBusy(true)
    setError('')
    try { await sendOfframpTokens(activeOrder) }
    catch (e: any) {
      setActiveOrder((current) => current?.reference === activeOrder.reference ? null : current)
      if (walletAddress) localStorage.removeItem(`zs:ramp:active:${walletAddress}`)
      setError(e?.message || 'Could not send tokens. The failed trade was cleared; create a new sell when ready.')
    }
    finally { setBusy(false) }
  }

  const retryBuyPayment = async () => {
    if (!activeOrder || activeOrder.mode !== 'buy' || !activeOrder.depositAccount || !token) return
    if (pin.length !== 4) return setError('Enter your 4-digit ZeroSpend PIN to retry payment.')
    setBusy(true)
    setError('')
    try {
      const balance = await zerospendApi.vaBalance(token)
      if (Number(balance.available || 0) < activeOrder.amount) {
        throw new Error(`Your Naira balance is ${formatNgn(Number(balance.available || 0))}. Add funds before retrying.`)
      }
      const { twoFactorToken } = await zerospendApi.authorize2FA(token, 'pin', pin)
      await zerospendApi.vaWithdraw(token, twoFactorToken, {
        amount: activeOrder.amount,
        bankCode: activeOrder.depositAccount.bankCode,
        accountNumber: activeOrder.depositAccount.accountNumber,
        beneficiaryName: activeOrder.depositAccount.accountName,
        paymentReason: activeOrder.reference || 'ZeroSpend on-ramp',
      })
      setActiveOrder({ ...activeOrder, paymentSent: true })
      setPin('')
      setNotice('Naira payment sent. We’ll track stablecoin delivery below.')
      refreshWalletBalances()
      window.setTimeout(refreshWalletBalances, 2500)
      window.setTimeout(refreshWalletBalances, 7000)
    } catch (e: any) {
      setError(e?.message || 'Could not send the Naira payment. Check your balance and try again.')
    } finally {
      setBusy(false)
    }
  }

  const refreshAll = async () => {
    await refreshBalances()
  }

  const activeStatusText = activeOrder
    ? activeOrder.mode === 'buy'
      ? activeOrder.deliveryDetected
        ? 'Stablecoin received.'
        : activeOrder.paymentSent ? `Waiting for ${activeOrder.asset}.` : 'Complete your payment to continue.'
      : activeOrder.paymentSent ? 'Waiting for your bank payout.' : 'Send stablecoin to continue.'
    : ''

  const cooldownSeconds = Math.max(0, Math.ceil((cooldownUntil - cooldownNow) / 1000))
  const canSubmit = !busy && cooldownSeconds === 0 && !quoteLoading && !!quote && pin.length === 4 &&
    (mode === 'buy'
      ? numericAmount >= MIN_NGN && balanceNgn !== null && balanceNgn >= numericAmount
      : numericAmount > 0 && sellMeetsMinimum && !!selectedBank && !!accountName && sellBalancesEnough)

  const currentStatus = activeOrder?.status || ''
  const activeFeeDue = activeOrder?.mode === 'buy' && activeOrder.deliveryDetected && activeOrder.feeAmount > 0 && activeOrder.treasuryStatus !== 'received'
  const activeTradeComplete = activeOrder?.mode === 'buy'
    ? Boolean(activeOrder.deliveryDetected)
    : /success|complete|succeed|confirm|paid/.test(currentStatus)
  const visibleTradeStatus = activeOrder?.mode === 'buy' && !activeOrder.deliveryDetected && /success|complete|succeed|confirm|paid/.test(currentStatus)
    ? 'Checking wallet'
    : activeOrder?.deliveryDetected && activeOrder.mode === 'buy'
      ? 'Stablecoin received'
      : statusLabel(currentStatus)
  const activeTrackingComplete = activeOrder && (activeOrder.mode === 'buy'
    ? activeOrder.deliveryDetected && (activeOrder.feeAmount <= 0 || activeOrder.treasuryStatus === 'received')
    : /success|complete|succeed|confirm|paid|fail|expire|cancel/.test(currentStatus))

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="mb-6">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-green-800">Wallet</p>
        <h1 className="text-2xl font-bold tracking-tight text-gray-950 sm:text-3xl">Buy & sell stablecoins</h1>
        <p className="mt-1 text-sm text-gray-600">Buy with Naira or sell to your bank account.</p>
      </header>

      <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-6" aria-labelledby="trade-form-title">
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-gray-200 bg-white p-1" role="group" aria-label="Trade direction">
          <button type="button" aria-pressed={mode === 'buy'} onClick={() => switchMode('buy')} className={`min-h-11 rounded-lg px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 ${mode === 'buy' ? 'bg-green-800 text-white shadow-sm' : 'bg-white text-gray-600 hover:bg-green-50 hover:text-green-900'}`}>
            <ArrowDownLeft size={16} className="mr-1.5 inline" aria-hidden /> Buy
          </button>
          <button type="button" aria-pressed={mode === 'sell'} onClick={() => switchMode('sell')} className={`min-h-11 rounded-lg px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 ${mode === 'sell' ? 'bg-green-800 text-white shadow-sm' : 'bg-white text-gray-600 hover:bg-green-50 hover:text-green-900'}`}>
            <ArrowUpRight size={16} className="mr-1.5 inline" aria-hidden /> Sell
          </button>
        </div>

        <h2 id="trade-form-title" className="text-lg font-semibold text-gray-950">{mode === 'buy' ? `Buy ${asset}` : `Sell ${asset}`}</h2>

        <form onSubmit={submitTrade} className="mt-5 space-y-4" aria-busy={busy}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ramp-asset" className="block text-xs font-semibold text-gray-700">Stablecoin</label>
              <div id="ramp-asset" className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Choose stablecoin">
                {([{ symbol: 'USDC', label: 'USD Coin' }, { symbol: 'USDT', label: 'Tether' }] as const).map(({ symbol, label }) => (
                  <button key={symbol} type="button" role="radio" aria-checked={asset === symbol} onClick={() => setAsset(symbol)} disabled={busy}
                    className={`flex min-h-12 items-center gap-2 rounded-lg border px-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 disabled:cursor-not-allowed disabled:opacity-60 ${asset === symbol ? 'border-green-700 bg-green-50 text-gray-950' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50'}`}>
                    <StablecoinLogo symbol={symbol} size={24} />
                    <span><span className="block text-sm font-semibold">{symbol}</span><span className="block text-[11px] text-gray-500">{label}</span></span>
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ramp-amount" className="block text-xs font-semibold text-gray-700">{mode === 'buy' ? 'You pay (NGN)' : `You sell (${asset})`}</label>
              <input id="ramp-amount" value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, ''))} className={inputCls} inputMode="decimal" autoComplete="off" placeholder={mode === 'buy' ? `${MIN_NGN.toLocaleString()} minimum` : '1 minimum'} disabled={busy} required aria-describedby="ramp-amount-help" />
              <p id="ramp-amount-help" className="text-xs text-gray-500">{mode === 'buy' ? `Minimum buy is ₦${MIN_NGN.toLocaleString()}.` : `Minimum sale is 1 ${asset}.`}</p>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
                <Wallet size={16} className="text-green-800" aria-hidden />
                {mode === 'buy' ? 'Naira balance' : `${asset} wallet balance`}
              </div>
              <button type="button" onClick={() => void refreshBalances()} disabled={balanceLoading} className="min-h-10 rounded-md px-2 text-xs font-semibold text-green-800 hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 disabled:opacity-60">
                <RefreshCw size={13} className={`mr-1 inline ${balanceLoading ? 'animate-spin' : ''}`} aria-hidden /> Refresh
              </button>
            </div>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-gray-950">
              {balanceLoading && (mode === 'buy' ? balanceNgn === null : tokenBalances[asset] === null)
                ? 'Checking balance…'
                : mode === 'buy'
                  ? balanceNgn === null ? 'Balance unavailable' : formatNgn(balanceNgn)
                  : tokenBalances[asset] === null ? 'Balance unavailable' : formatToken(tokenBalances[asset] || 0, asset)}
            </p>
            {mode === 'buy' && (userVa?.account_number ? (
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-600">
                <span className="font-medium text-gray-700">{userVa.bank_name || 'Your ZeroSpend bank'}</span>
                <span aria-hidden>·</span>
                <span className="font-mono font-medium tracking-wide text-gray-900">{userVa.account_number}</span>
                <button type="button" onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(userVa.account_number)
                    setVaCopied(true)
                    window.setTimeout(() => setVaCopied(false), 1600)
                  } catch {
                    setBalanceError('Could not copy the account number. Select and copy it manually.')
                  }
                }} className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-green-800 transition hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700" aria-label={vaCopied ? 'Account number copied' : 'Copy virtual account number'}>
                  {vaCopied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
                  {vaCopied ? 'Copied' : 'Copy account'}
                </button>
              </div>
            ) : <p className="mt-2 text-xs text-gray-500">Set up your ZeroSpend account to get a Naira account number for funding.</p>)}
            {balanceError && <p className="mt-1 text-xs text-amber-800" role="status">{balanceError}</p>}
            {mode === 'buy' && balanceNgn !== null && numericAmount > balanceNgn && numericAmount > 0 && <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-red-700"><AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden />Your Naira balance is too low. Add funds before you continue.</p>}
            {mode === 'sell' && tokenBalances[asset] !== null && numericAmount > (tokenBalances[asset] || 0) && numericAmount > 0 && <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-red-700"><AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden />Your {asset} balance is too low for this sale.</p>}
            {mode === 'sell' && quote && tokenBalances[asset] !== null && tokenBalances[asset]! < numericAmount + feeAmount && <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-red-700"><AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden />Your {asset} balance is too low to cover the sale and fee.</p>}
          </div>

          {mode === 'sell' && (
            <fieldset className="space-y-4 rounded-lg border border-gray-200 p-4">
              <legend className="px-1 text-sm font-semibold text-gray-900">Bank destination</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="ramp-bank" className="block text-xs font-semibold text-gray-700">Bank</label>
                  <div className="relative">
                    <button
                      id="ramp-bank"
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={bankPickerOpen}
                      onClick={() => { setBankSearch(''); setBankPickerOpen((open) => !open) }}
                      className={`${inputCls} flex items-center justify-between text-left disabled:cursor-not-allowed`}
                      disabled={banksLoading || busy}
                    >
                      <span className={selectedBank ? 'text-gray-900' : 'text-gray-500'}>{banksLoading ? 'Loading banks…' : selectedBank?.name || 'Choose your bank'}</span>
                      <ChevronDown size={16} className="shrink-0 text-gray-500" aria-hidden />
                    </button>
                    {bankPickerOpen && !banksLoading && !busy && <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
                      <div className="border-b border-gray-100 p-2">
                        <div className="relative">
                          <Search size={15} className="pointer-events-none absolute left-3 top-3.5 text-gray-400" aria-hidden />
                          <input
                            autoFocus
                            type="search"
                            value={bankSearch}
                            onChange={(event) => setBankSearch(event.target.value)}
                            onKeyDown={(event) => { if (event.key === 'Escape') setBankPickerOpen(false) }}
                            className={`${inputCls} py-2.5 pl-9`}
                            placeholder="Search banks"
                            aria-label="Search banks"
                          />
                        </div>
                      </div>
                      <ul role="listbox" aria-label="Banks" className="max-h-64 overflow-y-auto p-1">
                        {filteredBanks.length ? filteredBanks.map((bank) => <li key={bank.isVa ? 'zero-spend-va' : bank.code} role="option" aria-selected={bank.isVa ? isVaBankSelected : bank.code === bankCode}>
                          <button type="button" className={`w-full rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-green-50 hover:text-green-900 ${bank.code === bankCode ? 'font-semibold text-green-900' : 'text-gray-800'}`} onClick={() => {
                            if (bank.isVa && userVa) {
                              setBankCode(bank.code)
                              setAccountNumber(userVa.account_number)
                              setAccountName('')
                            } else if (bank.code !== bankCode) {
                              setBankCode(bank.code)
                              setAccountNumber('')
                              setAccountName('')
                            }
                            setBankPickerOpen(false)
                            setBankSearch('')
                          }}><span>{bank.name}</span>{bank.isVa && <span className="ml-2 rounded-full border border-green-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-green-800">Default</span>}</button>
                        </li>) : <li className="px-3 py-5 text-center text-sm text-gray-500">No banks match “{bankSearch}”.</li>}
                      </ul>
                    </div>}
                  </div>
                  {userVa?.account_number && accountNumber === userVa.account_number && <p className="text-xs text-gray-500">Your ZeroSpend VA is selected by default.</p>}
                  {isVaBankSelected && !vaBankOption?.code && <p className="text-xs text-amber-800">Flipeet has no bank code for this VA. Choose a supported bank to continue.</p>}
                  {banksError && <p className="text-xs text-red-700">{banksError} <button type="button" className="rounded-sm font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700" onClick={() => void loadBanks()}>Retry</button></p>}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ramp-account-number" className="block text-xs font-semibold text-gray-700">Account number</label>
                  <input id="ramp-account-number" value={accountNumber} onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, '').slice(0, 10))} className={inputCls} inputMode="numeric" autoComplete="off" placeholder="10-digit account number" disabled={busy} required minLength={10} maxLength={10} />
                  <div aria-live="polite" className="min-h-5 text-xs">
                    {resolving ? <span className="text-gray-600">Checking account name…</span> : accountName ? <div className="space-y-1"><span className="flex min-w-0 items-start gap-1 font-medium text-green-800" title={accountName}><CheckCircle2 size={14} className="mt-0.5 shrink-0" aria-hidden /><span className="min-w-0 whitespace-normal break-words">{accountName}</span></span>{isVaBankSelected && account?.name && <p className="pl-5 text-gray-600">VA holder: {account.name}</p>}</div> : accountNumber.length === 10 && bankCode ? <span className="text-red-700">Could not verify this account. Check the details.</span> : <span className="text-gray-500">We’ll confirm the account name before sending.</span>}
                  </div>
                </div>
              </div>
            </fieldset>
          )}

          <div className="space-y-1.5">
            <label htmlFor="ramp-pin" className="block text-xs font-semibold text-gray-700">ZeroSpend PIN</label>
            <div className="relative">
              <input id="ramp-pin" type="password" inputMode="numeric" autoComplete="off" minLength={4} maxLength={4} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} className={`${inputCls} pr-11`} placeholder="4-digit PIN" disabled={busy} required />
              <ShieldCheck size={16} className="absolute right-3 top-3.5 text-gray-400" aria-hidden />
            </div>
          </div>

          {quote && (
            <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-4" aria-live="polite">
              <div className="flex justify-between gap-4 text-sm"><span className="text-gray-600">{mode === 'buy' ? 'You pay' : 'You sell'}</span><span className="flex items-center gap-1.5 font-mono font-medium tabular-nums text-gray-950">{mode === 'buy' ? formatNgn(numericAmount) : <><span>{numericAmount.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span><StablecoinLogo symbol={asset} size={17} /><span className="sr-only">{asset}</span></>}</span></div>
              <div className="flex justify-between gap-4 text-sm"><span className="text-gray-600">{mode === 'buy' ? 'Estimated stablecoin' : 'Estimated bank payout'}</span><span className="flex items-center gap-1.5 font-mono font-semibold tabular-nums text-gray-950">{mode === 'buy' ? <><span>{quote.receive.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span><StablecoinLogo symbol={asset} size={17} /><span className="sr-only">{asset}</span></> : formatNgn(quote.receive)}</span></div>
              <div className="flex justify-between gap-4 text-sm"><span className="text-gray-600">Fee</span><span className="flex items-center gap-1.5 font-mono font-medium tabular-nums text-gray-800"><span>{feeAmount.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span><StablecoinLogo symbol={asset} size={16} /><span className="sr-only">{asset}</span></span></div>
              {mode === 'sell' && <div className="flex justify-between gap-4 border-t border-gray-100 pt-2 text-sm"><span className="font-semibold text-gray-900">Total to send</span><span className="flex items-center gap-1.5 text-right font-mono font-semibold tabular-nums text-gray-950"><span>{sellTotal.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span><StablecoinLogo symbol={asset} size={16} /><span className="sr-only">{asset}</span></span></div>}
              <div className="flex justify-between gap-4 border-t border-gray-100 pt-2 text-xs text-gray-500"><span>Rate</span><span>{quote.rate.toLocaleString(undefined, { maximumFractionDigits: 4 })} NGN / {asset}</span></div>
            </div>
          )}
          {quoteLoading && <p className="text-xs text-gray-600" role="status">Getting a live rate…</p>}
          {quoteError && <p className="text-xs font-medium text-red-700" role="alert">{quoteError}</p>}
          {mode === 'sell' && numericAmount > 0 && !sellMeetsMinimum && <p className="text-xs font-medium text-red-700">The minimum sale is 1 {asset}.</p>}
          {mode === 'buy' && numericAmount > 0 && numericAmount < MIN_NGN && <p className="text-xs font-medium text-red-700">The minimum buy is ₦{MIN_NGN.toLocaleString()}.</p>}

          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800" role="alert">{error}</p>}
          {notice && <p className="rounded-lg border border-green-200 bg-green-50 px-3.5 py-3 text-sm text-green-900" role="status">{notice}</p>}
          <button type="submit" className={`${buttonCls} w-full`} disabled={!canSubmit}>
            {busy ? <><RefreshCw size={16} className="animate-spin" aria-hidden />{mode === 'buy' ? 'Starting buy…' : 'Starting sale…'}</> : cooldownSeconds > 0 ? `Wait ${cooldownSeconds}s` : mode === 'buy' ? `Buy ${asset}` : `Sell ${asset}`}
          </button>
          {!quote && !quoteLoading && <p className="text-center text-xs text-gray-500">Enter an amount to see your live quote before continuing.</p>}
        </form>
      </section>

      {activeOrder && (
        <section className="mt-5 rounded-xl border border-gray-200 bg-white p-4 sm:p-5" aria-labelledby="active-order-heading">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Current trade</p>
              <h2 id="active-order-heading" className="mt-1 text-lg font-semibold text-gray-950">{activeOrder.mode === 'buy' ? 'Buying' : 'Selling'} {activeOrder.asset}</h2>
            </div>
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${activeTradeComplete ? 'border-green-200 bg-white text-green-800' : /fail|expire/.test(currentStatus) ? 'border-red-200 bg-white text-red-800' : 'border-gray-200 bg-white text-gray-700'}`}>
              {activeTradeComplete ? <CheckCircle2 size={14} aria-hidden /> : <Clock3 size={14} aria-hidden />}
              {visibleTradeStatus}
            </span>
          </div>
          <p className="mt-3 text-sm text-gray-700">{activeStatusText}</p>
          {!activeTrackingComplete && <p className="mt-3 flex items-start gap-2 rounded-xl border border-green-100 bg-white px-3.5 py-3 text-sm leading-5 text-gray-700" role="status">
            <Info size={16} className="mt-0.5 shrink-0 text-green-800" aria-hidden />
            <span>Keep this page open while we track your trade.</span>
          </p>}
          <dl className="mt-4 grid gap-3 border-t border-gray-100 pt-4 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-gray-500">Reference</dt><dd className="mt-1 break-all font-mono text-xs text-gray-900">{activeOrder.reference}</dd></div>
            <div><dt className="text-xs text-gray-500">{activeOrder.mode === 'buy' ? 'Buying amount' : 'Bank payout estimate'}</dt><dd className="mt-1 font-medium text-gray-900">{activeOrder.mode === 'buy' ? formatNgn(activeOrder.amount) : formatNgn(activeOrder.receiveAmount)}</dd></div>
            {activeOrder.mode === 'buy' && activeOrder.depositAccount?.accountNumber && <div><dt className="text-xs text-gray-500">Payment account</dt><dd className="mt-1 text-gray-900">{activeOrder.depositAccount.bankName} · {activeOrder.depositAccount.accountNumber}</dd></div>}
            {activeOrder.mode === 'sell' && <div><dt className="text-xs text-gray-500">Payout account</dt><dd className="mt-1 text-gray-900">{activeOrder.accountNumber} · {activeOrder.bankName}</dd></div>}
          </dl>
          {activeOrder.mode === 'sell' && !activeOrder.paymentSent && <button type="button" className={`${buttonCls} mt-4 w-full sm:w-auto`} onClick={() => void retrySellSend()} disabled={busy}>Send {formatToken(activeOrder.amount, activeOrder.asset)}</button>}
          {activeOrder.mode === 'buy' && !activeOrder.paymentSent && activeOrder.depositAccount && <button type="button" className={`${buttonCls} mt-4 w-full sm:w-auto`} onClick={() => void retryBuyPayment()} disabled={busy || pin.length !== 4}>{busy ? 'Sending payment…' : 'Retry Naira payment'}</button>}
          {activeFeeDue && <div className="mt-4 flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm text-gray-900">{activeOrder.feePaymentPending
            ? <>Finalizing{activeOrder.feeSignature ? <> · <span className="font-mono">{activeOrder.feeSignature.slice(0, 8)}…</span></> : ''}…</>
            : <>Ready to finalize.</>}</p>{!activeOrder.feePaymentPending && <button type="button" className={buttonCls} onClick={() => void payOnrampFee(activeOrder)} disabled={feeBusyRef === activeOrder.reference}>{feeBusyRef === activeOrder.reference ? 'Finalizing…' : 'Finalize'}</button>}</div>}
        </section>
      )}

      <section className="mt-6" aria-labelledby="trade-activity-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="trade-activity-heading" className="text-lg font-semibold text-gray-950">Track your trade</h2>
          <button type="button" onClick={() => void refreshAll()} disabled={balanceLoading || !activeOrder} className={secondaryButtonCls}><RefreshCw size={14} className={balanceLoading ? 'animate-spin' : ''} aria-hidden />Refresh</button>
        </div>
        {!activeOrder ? (
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-8 text-center"><Clock3 size={22} className="mx-auto text-gray-400" aria-hidden /><p className="mt-2 text-sm font-semibold text-gray-900">No open trade</p></div>
        ) : (
          <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-700" role="status">Tracking {activeOrder.mode === 'buy' ? 'your buy' : 'your sell'} · <span className="font-mono text-gray-950">{activeOrder.reference}</span></p>
        )}
      </section>
    </main>
  )
}
