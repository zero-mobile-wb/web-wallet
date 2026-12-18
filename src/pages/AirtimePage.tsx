import { useCallback, useEffect, useRef, useState } from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { Connection, PublicKey, Transaction } from '@solana/web3.js'
import {
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  createTransferInstruction,
} from '@solana/spl-token'
import { mapPrivyUser, isSolanaAddress, usePrivyChains } from '../lib/privy.tsx'
import { useAuth } from '../contexts/AuthContext'
import { zerospendApi } from '../services/zerospend'
import { env } from '../lib/env'
import { RefreshCw, CheckCircle2, Copy, AlertCircle, Info, ShieldCheck, Phone, Send, Clock } from 'lucide-react'
const RPC = env.rpcFastUrl
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

type Step = 'quote' | 'confirm' | 'pay' | 'verify' | 'done'

const NETWORKS = [
  { label: 'MTN', value: 'MTN', color: 'bg-orange-500', text: 'text-orange-600', border: 'border-orange-200', min: '₦5' },
  { label: 'Airtel', value: 'Airtel', color: 'bg-red-500', text: 'text-red-600', border: 'border-red-200', min: '₦50' },
  { label: 'GLO', value: 'GLO', color: 'bg-green-600', text: 'text-green-600', border: 'border-green-200', min: '₦10' },
  { label: '9mobile', value: '9mobile', color: 'bg-blue-500', text: 'text-blue-600', border: 'border-blue-200', min: '₦5000' },
]

const NGN_RATE = 1449
const FEE_RATE = 0.10

export default function AirtimePage() {
  const { token } = useAuth()
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const address = isSolanaAddress(privyUser?.walletAddress)
    ? privyUser!.walletAddress!
    : ''
  const { signSolanaTransaction } = usePrivyChains()

  const [step, setStep] = useState<Step>('quote')
  const [network, setNetwork] = useState<string>('')
  const [phone, setPhone] = useState<string>('')
  const [pin, setPin] = useState<string>('')
  const [amountNgn, setAmountNgn] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const [usdcAmount, setUsdcAmount] = useState<number | null>(null)
  const [feeUsdc, setFeeUsdc] = useState<number | null>(null)
  const [totalUsdc, setTotalUsdc] = useState<number | null>(null)

  const [reference, setReference] = useState<string>('')
  const [depositAddress, setDepositAddress] = useState<string>('')
  const [depositAmount, setDepositAmount] = useState<number | null>(null)
  const [treasuryAddress, setTreasuryAddress] = useState<string>('')
  const [statusText, setStatusText] = useState<string>('')

  const copyTimeout = useRef<NodeJS.Timeout | null>(null)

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

  const createOrder = async () => {
    if (!token) return setMsg({ ok: false, text: 'Set up ZeroSpend first.' })
    if (!network || !phone || !amountNgn || !pin)
      return setMsg({ ok: false, text: 'Fill in all fields including PIN.' })
    const n = Number(amountNgn)
    if (n <= 0) return setMsg({ ok: false, text: 'Amount must be greater than 0' })
    if (!totalUsdc) return setMsg({ ok: false, text: 'Invalid quote.' })
    if (!address) return setMsg({ ok: false, text: 'Connect your Solana wallet.' })

    setBusy(true); setMsg(null)
    try {
      // Exchange PIN for 2FA token
      const authRes: any = await zerospendApi.authorize2FA(token, 'pin', pin)
      const tf = authRes?.twoFactorToken
      if (!tf) throw new Error('No 2FA token returned')

      const res: any = await zerospendApi.airtimeInitialize(token, tf, {
        type: 'airtime',
        amount: n,
        phone,
        network,
      })
      setReference(res?.reference || res?.data?.reference || '')
      setDepositAddress(res?.deposit?.address || res?.data?.depositAddress || '')
      setDepositAmount(res?.deposit?.amount || res?.data?.deposit?.amount || null)
      setTreasuryAddress(res?.treasury?.address || res?.data?.treasury?.address || '')
      setStep('pay')
      setMsg({ ok: true, text: `Order ready. Pay ${(depositAmount ?? usdcAmount)!.toFixed(4)} USDC + ${feeUsdc!.toFixed(4)} USDC fee.` })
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
      const mint = new PublicKey(USDC_MINT)
      const fromAta = await getAssociatedTokenAddress(mint, owner)

      const dest1 = new PublicKey(depositAddress)
      const toAta1 = await getAssociatedTokenAddress(mint, dest1)
      const toInfo1 = await connection.getAccountInfo(toAta1)

      const dest2 = new PublicKey(treasuryAddress)
      const toAta2 = await getAssociatedTokenAddress(mint, dest2)
      const toInfo2 = await connection.getAccountInfo(toAta2)

      const tx = new Transaction()
      if (!toInfo1) tx.add(createAssociatedTokenAccountInstruction(owner, toAta1, dest1, mint))
      if (!toInfo2) tx.add(createAssociatedTokenAccountInstruction(owner, toAta2, dest2, mint))
      tx.add(createTransferInstruction(fromAta, toAta1, owner, Math.round((depositAmount ?? usdcAmount!) * 10 ** 6)))
      tx.add(createTransferInstruction(fromAta, toAta2, owner, Math.round(feeUsdc! * 10 ** 6)))
      tx.feePayer = owner
      tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash

      const signed = await signSolanaTransaction(tx)
      await connection.sendRawTransaction(signed.serialize())

      pollStatus()
    } catch (e: any) {
      setStep('quote')
      setMsg({ ok: false, text: e?.message || 'Send failed' })
    } finally { setBusy(false) }
  }

  const pollStatus = () => {
    if (!reference) return
    setBusy(true)
    let done = false
    const loop = async () => {
      for (let i = 0; i < 12 && !done; i++) {
        await new Promise(r => setTimeout(r, 2000))
        try {
          const s: any = await zerospendApi.airtimeStatus(reference)
          setStatusText(s?.status || 'pending')
          if (s?.status === 'completed') {
            done = true; setStep('done'); setMsg({ ok: true, text: `Airtime delivered to ${phone}.` }); break
          }
          if (/failed|error|expired/i.test(s?.status || '')) {
            done = true; setStep('quote'); setMsg({ ok: false, text: 'Delivery failed. Order reset.' }); break
          }
        } catch { /* keep polling */ }
      }
      if (!done) { setMsg({ ok: false, text: 'Still verifying. Check Transactions page.' }); setStep('quote') }
      setBusy(false)
    }
    loop()
  }

  const reset = () => {
    setStep('quote'); setNetwork(''); setPhone(''); setPin(''); setAmountNgn('')
    setUsdcAmount(null); setFeeUsdc(null); setTotalUsdc(null)
    setReference(''); setDepositAddress(''); setDepositAmount(null); setTreasuryAddress(''); setStatusText(''); setMsg(null)
  }

  const copyAddress = () => {
    if (!depositAddress) return
    navigator.clipboard.writeText(depositAddress)
    setMsg({ ok: true, text: 'Deposit address copied' })
    if (copyTimeout.current) clearTimeout(copyTimeout.current)
    copyTimeout.current = setTimeout(() => setMsg(null), 2000)
  }

  const isValidPhone = /^(\+234|0)[789][01]\d{8}$/.test(phone)
  const minAmount = NETWORKS.find(n => n.value === network)?.min || '₦5'
  const canCreate = !!(network && phone && amountNgn && isValidPhone && totalUsdc && address && pin.length >= 4)

  return (
    <main className="min-h-screen bg-[#fbfdfe] px-4 sm:px-6 lg:px-8 py-6">
      <div className="max-w-xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-white shadow-sm">
              <Phone size={20} strokeWidth={2.5} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-secondary tracking-tight">Buy Airtime</h1>
              <p className="text-textLight text-sm">Top up any Nigerian number with USDC from your wallet.</p>
            </div>
          </div>
        </div>

        {/* Step indicator */}
        <div className="flex items-center gap-2 mb-8">
          {[ 'quote', 'confirm', 'pay', 'verify', 'done' ].map((s, i) => {
            const active = step === s
            const completed = ['quote', 'confirm', 'pay', 'verify'].indexOf(s) < ['quote', 'confirm', 'pay', 'verify'].indexOf(step)
            return (
              <div key={s} className="flex items-center gap-2">
                {i > 0 && <div className={`w-px h-2 ${completed || active ? 'bg-primary' : 'bg-[#e5e7eb]'}`} />}
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                  active ? 'bg-primary text-white shadow-md' :
                  completed ? 'bg-[#10b981] text-white' :
                  'bg-[#f3f4f6] text-textLight border border-[#e5e7eb]'
                }`}>
                  {completed ? <CheckCircle2 size={14} strokeWidth={2.5} /> : String.fromCharCode(65 + i)}
                </div>
                <span className={`text-xs font-medium ${active ? 'text-primary' : 'text-textLight'}`}>
                  {s === 'quote' ? 'Details' : s === 'confirm' ? 'Confirm' : s === 'pay' ? 'Pay' : s === 'verify' ? 'Verifying' : 'Done'}
                </span>
              </div>
            )
          })}
        </div>

        {/* Quote Step - No PIN here */}
        {step === 'quote' && (
          <div className="bg-white rounded-2xl border border-[#e5e7eb] p-6 sm:p-8 shadow-sm mb-6">
            <h2 className="text-xs font-bold text-textLight uppercase tracking-wider mb-6">1. Order details</h2>

            {/* Network selection */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              {NETWORKS.map(n => (
                <button
                  key={n.value}
                  onClick={() => setNetwork(n.value)}
                  className={`flex flex-col items-center justify-center gap-1 px-3 py-3.5 rounded-xl border transition-all ${
                    network === n.value
                      ? `border-${n.color.replace('bg-', '').replace('-500', '-600')} bg-${n.color} text-white shadow-sm`
                      : `border-[#e5e7eb] text-text hover:border-primary hover:bg-[#f8fafc]`
                  }`}
                >
                  <span className={`text-xs font-bold ${n.text}`}>{n.label}</span>
                  <span className="text-[10px] opacity-70">{n.min}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
              <div>
                <label className="block text-xs font-bold text-textLight mb-2">Phone number</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={e => setPhone(e.target.value.replace(/\D/g, ''))}
                  placeholder="08031234567"
                  maxLength={11}
                  className={`w-full px-4 py-3.5 rounded-xl border transition-colors ${
                    isValidPhone ? 'border-success focus:border-success focus:ring-1 focus:ring-success/10' : 'border-[#e5e7eb] focus:border-primary focus:ring-1 focus:ring-primary/10'
                  } text-secondary`}
                />
                <p className="text-[10px] text-textLight mt-1.5">Nigerian number (0803, 0805, etc.)</p>
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight mb-2">Amount (NGN)</label>
                <input
                  type="number"
                  value={amountNgn}
                  onChange={e => setAmountNgn(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="e.g. 500"
                  className="w-full px-4 py-3.5 rounded-xl border border-[#e5e7eb] transition-colors focus:border-primary focus:ring-1 focus:ring-primary/10 text-secondary"
                />
                <p className="text-[10px] text-textLight mt-1.5">Min {minAmount} airtime</p>
              </div>
            </div>

            {/* Fee preview */}
            {totalUsdc != null && (
              <div className="bg-[#f0fdf4] border border-[#bbf7d0] rounded-xl p-5 mb-6">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-bold text-secondary">Airtime cost</span>
                  <span className="text-sm font-medium text-secondary">{Number(amountNgn || 0).toLocaleString()} NGN</span>
                </div>
                <div className="flex justify-between items-center mb-1">
                  <span className="text-sm text-textLight">USDC needed</span>
                  <span className="text-sm font-medium text-secondary">{usdcAmount!.toFixed(4)} USDC</span>
                </div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs text-orange-600 font-medium">ZeroSpend fee (10%)</span>
                  <span className="text-xs font-medium text-orange-600">+{feeUsdc!.toFixed(4)} USDC</span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-[#bbf7d0]/50">
                  <span className="font-bold text-secondary">Total to pay</span>
                  <span className="font-bold text-success">{totalUsdc!.toFixed(4)} USDC</span>
                </div>
              </div>
            )}

            <button
              onClick={() => setStep('confirm')}
              disabled={busy || !network || !phone || !amountNgn || !isValidPhone || !totalUsdc || !address}
              className={`w-full py-4.5 rounded-xl text-lg font-bold transition-all ${
                (busy || !network || !phone || !amountNgn || !isValidPhone || !totalUsdc || !address)
                  ? 'bg-[#e5e7eb] text-textLight cursor-not-allowed'
                  : 'bg-primary text-white hover:bg-[#0a4d45] shadow-md hover:shadow-lg'
              }`}
            >
              {busy ? 'Creating order…' : 'Next: Confirm'}
            </button>

            {!address && (
              <div className="mt-4 p-3.5 rounded-lg bg-orange-50 border border-orange-100 flex items-start gap-3">
                <Info className="w-4 h-4 text-orange-600 mt-0.5" />
                <p className="text-xs text-orange-800 leading-relaxed">Connect your Privy Solana wallet to pay.</p>
              </div>
            )}
          </div>
        )}

        {/* Confirm Step - PIN appears here */}
        {step === 'confirm' && (
          <div className="bg-white rounded-2xl border border-[#e5e7eb] p-6 sm:p-8 shadow-sm mb-6">
            <h2 className="text-xs font-bold text-textLight uppercase tracking-wider mb-6">2. Confirm & authorize</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
              <div>
                <label className="block text-xs font-bold text-textLight mb-2">Security PIN</label>
                <input
                  type="password"
                  value={pin}
                  onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  maxLength={4}
                  className={`w-full px-4 py-3.5 rounded-xl border border-[#e5e7eb] transition-colors focus:border-primary focus:ring-1 focus:ring-primary/10 text-secondary`}
                />
                <p className="text-[10px] text-textLight mt-1.5">Your ZeroSpend 2FA PIN</p>
              </div>
              <div className="flex items-end">
                <ShieldCheck className="w-8 h-8 text-primary" />
              </div>
            </div>

            <div className="bg-[#f8fafc] border border-[#e5e7eb] rounded-xl p-5 mb-6">
              <div className="flex justify-between items-center mb-2">
                <span className="text-sm font-bold text-secondary">Airtime cost</span>
                <span className="text-sm font-medium text-secondary">{Number(amountNgn || 0).toLocaleString()} NGN</span>
              </div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-sm text-textLight">USDC needed</span>
                <span className="text-sm font-medium text-secondary">{usdcAmount!.toFixed(4)} USDC</span>
              </div>
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs text-orange-600 font-medium">ZeroSpend fee (10%)</span>
                <span className="text-xs font-medium text-orange-600">+{feeUsdc!.toFixed(4)} USDC</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-[#e5e7eb]/50">
                <span className="font-bold text-secondary">Total USDC</span>
                <span className="font-bold text-success">{totalUsdc!.toFixed(4)} USDC</span>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setStep('quote')}
                className="flex-1 py-4.5 rounded-xl border border-[#e5e7eb] text-sm font-medium text-textLight hover:bg-[#f8fafc] transition-all"
              >
                Back
              </button>
              <button
                onClick={createOrder}
                disabled={busy || pin.length < 4}
                className={`flex-1 py-4.5 rounded-xl text-lg font-bold transition-all ${
                  (busy || pin.length < 4)
                    ? 'bg-[#e5e7eb] text-textLight cursor-not-allowed'
                    : 'bg-primary text-white hover:bg-[#0a4d45] shadow-md hover:shadow-lg'
                }`}
              >
                {busy ? 'Authorizing…' : 'Confirm & Pay'}
              </button>
            </div>
          </div>
        )}

        {/* Pay Step */}
        {step === 'pay' && (
          <div className="bg-white rounded-2xl border border-[#e5e7eb] p-6 sm:p-8 shadow-sm mb-6">
            <h2 className="text-xs font-bold text-textLight uppercase tracking-wider mb-6">3. Pay from wallet</h2>

            <div className="bg-[#fef2f2] border border-[#fecaca] rounded-xl p-4 mb-6 flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-red-600" />
              <div>
                <p className="text-sm font-bold text-red-800">Send USDC to deposit address</p>
                <p className="text-xs text-red-600 mt-1">Your Solana wallet must hold enough USDC to cover this payment.</p>
              </div>
            </div>

            <div className="space-y-3 mb-6">
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium text-secondary">Deposit address</span>
                <button onClick={copyAddress} className="text-xs text-primary hover:underline flex items-center gap-1">
                  <Copy size={14} /> Copy
                </button>
              </div>
              <div className="flex items-center gap-2 bg-[#f8fafc] border border-[#e5e7eb] rounded-xl p-3">
                <span className="text-xs font-mono text-text truncate">{depositAddress}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium text-secondary">Airtime cost (to Bitrefill)</span>
                <span className="text-sm font-bold text-secondary">{((depositAmount ?? usdcAmount) || 0).toFixed(4)} USDC</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium text-secondary">ZeroSpend fee (to treasury)</span>
                <span className="text-sm font-medium text-secondary">{feeUsdc!.toFixed(4)} USDC</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-[#e5e7eb]/50">
                <span className="font-bold text-secondary">Total USDC</span>
                <span className="font-bold text-success">{(((depositAmount ?? usdcAmount) || 0) + feeUsdc!).toFixed(4)} USDC</span>
              </div>
              <p className="text-[10px] text-textLight">Solana (USDC) · send exact amounts · no memo needed</p>
            </div>

            <button
              onClick={payFromWallet}
              disabled={busy || !depositAddress}
              className={`w-full py-4.5 rounded-xl text-lg font-bold transition-all ${
                (busy || !depositAddress) ? 'bg-[#e5e7eb] text-textLight cursor-not-allowed' : 'bg-primary text-white hover:bg-[#0a4d45] shadow-md hover:shadow-lg'
              }`}
            >
              {busy ? 'Sending USDC…' : 'Pay from Wallet'}
            </button>
            <button onClick={() => setStep('quote')} className="w-full py-3.5 rounded-xl border border-[#e5e7eb] text-sm font-medium text-textLight hover:bg-[#f8fafc] mt-3">Start over</button>
          </div>
        )}

        {/* Verify Step */}
        {step === 'verify' && (
          <div className="bg-white rounded-2xl border border-[#e5e7eb] p-6 sm:p-8 shadow-sm text-center mb-6">
            <div className="w-16 h-16 rounded-full bg-[#f0fdf4] flex items-center justify-center mx-auto mb-4">
              <Clock size={28} className="text-success animate-spin" />
            </div>
            <h3 className="text-lg font-bold text-secondary mb-2">Verifying delivery…</h3>
            <p className="text-textLight text-sm mb-4">We’re confirming your USDC payment and airtime delivery.</p>
            <div className="flex justify-center items-center gap-2 mb-6">
              <span className="font-mono text-xs text-primary">{statusText || 'checking…'}</span>
            </div>
            <p className="text-[10px] text-textLight">This usually takes under a minute.</p>
          </div>
        )}

        {/* Done Step */}
        {step === 'done' && (
          <div className="bg-white rounded-2xl border border-[#bbf7d0] p-6 sm:p-8 shadow-sm text-center mb-6">
            <div className="w-16 h-16 rounded-full bg-[#f0fdf4] flex items-center justify-center mx-auto mb-4">
              <ShieldCheck size={28} className="text-success" />
            </div>
            <h3 className="text-lg font-bold text-secondary mb-2">Airtime delivered ✅</h3>
            <p className="text-textLight text-sm mb-6">{phone} received {Number(amountNgn || 0).toLocaleString()} NGN airtime on {network}.</p>
            <button onClick={reset} className="bg-primary text-white px-6 py-2.5 rounded-xl font-bold hover:bg-[#0a4d45] shadow-md hover:shadow-lg transition-all">Buy again</button>
          </div>
        )}

        {/* Message toast */}
        {msg && (
          <div className={`mt-4 p-3.5 rounded-lg text-sm font-medium flex items-center gap-2 ${
            msg.ok ? 'bg-[#f0fdf4] text-success border border-[#bbf7d0]' : 'bg-[#fef2f2] text-red-600 border border-[#fecaca]'
          }`}>
            {msg.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            {msg.text}
          </div>
        )}
      </div>
    </main>
  )
}
