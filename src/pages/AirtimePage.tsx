import { useCallback, useEffect, useState } from 'react'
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
import { RefreshCw, Zap, CheckCircle2 } from 'lucide-react'
const RPC = env.rpcFastUrl
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

type Step = 'quote' | 'create' | 'pay' | 'verify' | 'done'

const NETWORKS = [
  { label: 'MTN', value: 'MTN' },
  { label: 'Airtel', value: 'Airtel' },
  { label: 'GLO', value: 'GLO' },
  { label: '9mobile', value: '9mobile' },
]

export default function AirtimePage() {
  const { token, account } = useAuth()
  const { user: realPrivyUser } = usePrivy()
  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const address = isSolanaAddress(privyUser?.walletAddress)
    ? privyUser!.walletAddress!
    : isSolanaAddress(account?.walletAddress)
      ? account!.walletAddress!
      : ''
  const { signSolanaTransaction } = usePrivyChains()

  const [step, setStep] = useState<Step>('quote')
  const [network, setNetwork] = useState<string>('')
  const [phone, setPhone] = useState<string>('')
  const [amountNgn, setAmountNgn] = useState<string>('')
  const [pin, setPin] = useState<string>('')
  const [twoFactorToken, setTwoFactorToken] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  // Quote result
  const [usdcAmount, setUsdcAmount] = useState<number | null>(null)
  const [feeUsdc, setFeeUsdc] = useState<number | null>(null)
  const [totalUsdc, setTotalUsdc] = useState<number | null>(null)

  // Order result
  const [reference, setReference] = useState<string>('')
  const [depositAddress, setDepositAddress] = useState<string>('')
  const [statusText, setStatusText] = useState<string>('')

  const ngnRate = 1449 // USDC_NGN_RATE from server; should match env.USDC_NGN_RATE

  const quoteUsdc = useCallback(() => {
    const n = Number(amountNgn)
    if (!n || n <= 0) { setUsdcAmount(null); setFeeUsdc(null); setTotalUsdc(null); return }
    const usdc = n / ngnRate
    const fee = Math.round((usdc * 0.10) * 1e6) / 1e6
    const total = Math.round((usdc + fee) * 1e6) / 1e6
    setUsdcAmount(usdc)
    setFeeUsdc(fee)
    setTotalUsdc(total)
  }, [amountNgn])

  useEffect(() => { quoteUsdc() }, [amountNgn, quoteUsdc])

  const createOrder = async () => {
    if (!token) return setMsg({ ok: false, text: 'Set up ZeroSpend first.' })
    if (!network || !phone || !amountNgn) return setMsg({ ok: false, text: 'Fill network, phone and amount.' })
    const n = Number(amountNgn)
    if (n <= 0) return setMsg({ ok: false, text: 'Amount must be greater than 0' })
    if (!totalUsdc) return setMsg({ ok: false, text: 'Invalid quote.' })
    if (!address) return setMsg({ ok: false, text: 'No Privy Solana wallet connected.' })

    setBusy(true); setMsg(null)
    try {
      let tf = twoFactorToken
      if (!tf) {
        const res = await zerospendApi.authorize2FA(token, 'pin', pin)
        tf = res.twoFactorToken
        setTwoFactorToken(tf)
      }
      const res: any = await zerospendApi.airtimeInitialize(token, tf, {
        type: 'airtime',
        amount: n,
        phone,
        network,
      })
      setReference(res?.reference || res?.data?.reference || '')
      setDepositAddress(res?.deposit?.address || res?.data?.depositAddress || '')
      setStep('create')
      setMsg({ ok: true, text: `Order created. Pay ${totalUsdc} USDC to the address below.` })
    } catch (e: any) {
      setMsg({ ok: false, text: e?.body?.details?.data?.message || e?.body?.details?.message || e?.message || 'Could not create order' })
    } finally { setBusy(false) }
  }

  const payFromWallet = async () => {
    if (!address) return setMsg({ ok: false, text: 'No Privy Solana wallet connected.' })
    if (!depositAddress || !totalUsdc) return setMsg({ ok: false, text: 'No deposit address. Create order first.' })
    setBusy(true); setMsg(null); setStep('pay')
    try {
      const connection = new Connection(RPC, 'confirmed')
      const owner = new PublicKey(address)
      const dest = new PublicKey(depositAddress)
      const mint = new PublicKey(USDC_MINT)
      const fromAta = await getAssociatedTokenAddress(mint, owner)
      const toAta = await getAssociatedTokenAddress(mint, dest)
      const toInfo = await connection.getAccountInfo(toAta)
      const tx = new Transaction()
      if (!toInfo) tx.add(createAssociatedTokenAccountInstruction(owner, toAta, dest, mint))
      tx.add(createTransferInstruction(fromAta, toAta, owner, Math.round(totalUsdc * 10 ** 6)))
      tx.feePayer = owner
      tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash

      const signed = await signSolanaTransaction(tx)
      await connection.sendRawTransaction(signed.serialize())
      setStep('verify')
      setMsg({ ok: true, text: `Sent ${totalUsdc} USDC. Verifying delivery…` })
      pollStatus()
    } catch (e: any) {
      setStep('create')
      setMsg({ ok: false, text: e?.message || 'Send failed' })
    } finally { setBusy(false) }
  }

  const pollStatus = () => {
    if (!reference) return
    setBusy(true)
    let done = false
    const loop = async () => {
      for (let i = 0; i < 10 && !done; i++) {
        await new Promise(r => setTimeout(r, 2000))
        try {
          const s: any = await zerospendApi.airtimeStatus(reference)
          setStatusText(s?.status || 'pending')
          if (s?.status === 'completed') { done = true; setStep('done'); setMsg({ ok: true, text: `Airtime delivered to ${phone}.` }); break }
          if (/failed|error|expired/i.test(s?.status || '')) { done = true; setStep('create'); setMsg({ ok: false, text: 'Delivery failed. Order reset.' }); break }
        } catch { /* keep polling */ }
      }
      if (!done) { setMsg({ ok: false, text: 'Still verifying. Check status on the Transactions page.' }); setStep('create') }
      setBusy(false)
    }
    loop()
  }

  const reset = () => {
    setStep('quote'); setNetwork(''); setPhone(''); setAmountNgn('')
    setUsdcAmount(null); setFeeUsdc(null); setTotalUsdc(null)
    setReference(''); setDepositAddress(''); setStatusText(''); setMsg(null)
  }

  const isValidPhone = /^(\+234|0)[789][01]\d{8}$/.test(phone)

  return (
    <main className="w-full px-4 md:px-6 py-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-black mb-1">Buy Airtime</h1>
        <p className="text-sm text-gray-500">Send airtime to any Nigerian number. Paid in USDC from your wallet.</p>
      </div>

      {step === 'quote' && (
        <div className="bg-white rounded-2xl border border-gray-100 p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-2">Network</label>
              <div className="flex gap-2">
                {NETWORKS.map(n => (
                  <button
                    key={n.value}
                    onClick={() => setNetwork(n.value)}
                    className={`px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                      network === n.value ? 'bg-green-800 text-white border-green-800' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {n.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-2">Phone number</label>
              <input
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value.replace(/\D/g, ''))}
                placeholder="08031234567"
                className={`w-full px-3 py-2 rounded-lg border text-sm ${isValidPhone ? 'border-green-500' : 'border-gray-200'} focus:border-green-500 focus:ring-1 focus:ring-green-500`}
                maxLength={11}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-2">PIN</label>
              <input
                type="password"
                value={pin}
                onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:border-green-500 focus:ring-1 focus:ring-green-500"
                maxLength={4}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-2">Amount (NGN)</label>
              <input
                type="number"
                value={amountNgn}
                onChange={e => setAmountNgn(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="1000"
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:border-green-500 focus:ring-1 focus:ring-green-500"
              />
            </div>
          </div>

          {totalUsdc != null && (
            <div className="bg-green-50 border border-green-100 rounded-xl p-4 mb-6">
              <div className="flex justify-between items-center mb-2">
                <span className="text-sm text-gray-500">Airtime cost</span>
                <span className="text-sm font-medium">{Number(amountNgn || 0).toLocaleString()} NGN</span>
              </div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-sm text-gray-500">USDC needed</span>
                <span className="text-sm font-medium text-gray-800">{usdcAmount!.toFixed(4)} USDC</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-orange-600">ZeroSpend fee (10%)</span>
                <span className="text-xs font-medium text-orange-600">+{feeUsdc!.toFixed(4)} USDC</span>
              </div>
              <div className="flex justify-between items-center pt-2 text-xs border-t border-green-200">
                <span className="font-semibold text-gray-900">Total to pay</span>
                <span className="font-semibold text-green-700">{totalUsdc!.toFixed(4)} USDC</span>
              </div>
            </div>
          )}

          <button
            onClick={createOrder}
            disabled={busy || !network || !phone || !amountNgn || !isValidPhone || !totalUsdc || !address || !pin}
            className={`w-full py-3 rounded-lg text-lg font-medium transition-colors ${
              (busy || !network || !phone || !amountNgn || !isValidPhone || !totalUsdc || !address)
                ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                : 'bg-green-800 text-white hover:bg-green-900'
            }`}
          >
            {busy ? 'Creating order…' : 'Create Order'}
          </button>
          {!address && (
            <p className="text-xs text-gray-500 mt-3 text-center">Connect your Privy Solana wallet to pay.</p>
          )}
        </div>
      )}

      {step === 'create' && (
        <div className="bg-white rounded-2xl border border-gray-100 p-6">
          <div className="flex items-start gap-3 mb-4">
            <Zap size={24} className="text-green-700 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-black">Pay from wallet</h3>
              <p className="text-xs text-gray-500">Send exactly <span className="font-mono text-green-700">{totalUsdc!.toFixed(4)} USDC</span> to the address below.</p>
            </div>
          </div>

          <div className="bg-gray-50 border border-gray-100 rounded-lg p-4 mb-4">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-medium text-gray-500">Deposit address</span>
              <span className="text-xs font-mono text-gray-700 truncate flex-1">{depositAddress}</span>
            </div>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-medium text-gray-500">Amount</span>
              <span className="text-xs font-mono text-gray-700">{totalUsdc!.toFixed(4)} USDC</span>
            </div>
            <div className="text-xs text-gray-500">Solana (USDC) · send exact amount · no memo needed</div>
          </div>

          <button
            onClick={payFromWallet}
            disabled={busy || !depositAddress}
            className={`w-full py-3 rounded-lg text-lg font-medium transition-colors ${
              (busy || !depositAddress) ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-green-800 text-white hover:bg-green-900'
            }`}
          >
            {busy ? 'Sending USDC…' : 'Pay from Wallet'}
          </button>
          <button onClick={reset} className="w-full py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 mt-2">Start over</button>
        </div>
      )}

      {step === 'verify' && (
        <div className="bg-white rounded-2xl border border-gray-100 p-6 text-center">
          <RefreshCw size={32} className="mx-auto text-green-700 animate-spin mb-4" />
          <h3 className="text-sm font-semibold text-black mb-1">Verifying delivery…</h3>
          <p className="text-xs text-gray-500 mb-4">We’re confirming the airtime was delivered to {phone}.</p>
          <p className="text-xs text-gray-500">Status: <span className="font-mono">{statusText || 'checking…'}</span></p>
        </div>
      )}

      {step === 'done' && (
        <div className="bg-white rounded-2xl border border-green-100 p-6 text-center">
          <CheckCircle2 size={40} className="mx-auto text-green-700 mb-4" />
          <h3 className="text-sm font-semibold text-black mb-1">Airtime delivered ✅</h3>
          <p className="text-xs text-gray-500 mb-4">{phone} received {Number(amountNgn || 0).toLocaleString()} NGN airtime on {network}.</p>
          <button onClick={reset} className="bg-green-800 text-white px-5 py-2 rounded-lg text-sm font-medium hover:bg-green-900">Buy again</button>
        </div>
      )}

      {msg && (
        <div className={`mt-4 p-3 rounded-lg text-sm ${
          msg.ok ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-red-50 text-red-700 border border-red-100'
        }`}>{msg.text}</div>
      )}
    </main>
  )
}
