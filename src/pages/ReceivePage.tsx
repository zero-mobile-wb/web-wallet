import { useCallback, useEffect, useRef, useState } from 'react'
import QRCodeStyling from 'qr-code-styling'
import { Copy, Download, QrCode, Loader2, CheckCircle, AlertCircle, RotateCcw, ExternalLink } from 'lucide-react'
import * as React from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { usePrivyChains } from '../lib/privy'
import { mapPrivyUser } from '../lib/privy.tsx'
import { solanaApi } from '../services/solana'
import {
  getCctpFees,
  calculateCctpFees,
  solanaAddressToBytes32,
  evmAddressToBytes32,
  bs58Decode,
  CCTP_DOMAIN,
  pollAttestation,
  DEPOSIT_FOR_BURN_ABI,
} from '../services/cctp'
import { env } from '../lib/env'
import { encodeFunctionData } from 'viem'
import { PublicKey, Connection, Transaction } from '@solana/web3.js'
import {
  Contract,
  Address,
  nativeToScVal,
  rpc,
  TransactionBuilder,
  xdr,
  StrKey,
} from '@stellar/stellar-sdk'

type BridgeStatus = 'idle' | 'watching' | 'deposit-detected' | 'bridging' | 'attesting' | 'arrived' | 'error'

interface ChainInfo {
  id: 'solana' | 'base' | 'stellar'
  label: string
  address: string
  balance: string
  ready: boolean
  qrRef: React.RefObject<HTMLDivElement | null>
  logoUrl: string
  color: string
  bgColor: string
  borderColor: string
}

const CHAIN_LOGOS: Record<'solana' | 'base' | 'stellar', string> = {
  solana: 'https://cryptologos.cc/logos/solana-sol-logo.svg',
  base: 'https://icons.llamao.fi/icons/chains/rsz_base.jpg',
  stellar: 'https://cryptologos.cc/logos/stellar-xlm-logo.svg',
}

const CHAIN_CONFIG: Record<'solana' | 'base' | 'stellar', { 
  label: string; 
  color: string; 
  bgColor: string; 
  borderColor: string;
  cctpDomain: number;
}> = {
  solana: { label: 'Solana', color: '#9945FF', bgColor: '#F5F0FF', borderColor: '#E9D5FF', cctpDomain: CCTP_DOMAIN.Solana },
  base: { label: 'Base', color: '#0052FF', bgColor: '#EFF6FF', borderColor: '#DBEAFE', cctpDomain: CCTP_DOMAIN.Base },
  stellar: { label: 'Stellar', color: '#7C3AED', bgColor: '#F5F0FF', borderColor: '#E9D5FF', cctpDomain: CCTP_DOMAIN.Stellar },
}

const INITIAL_CHAINS: Record<'solana' | 'base' | 'stellar', Omit<ChainInfo, 'qrRef'>> = {
  solana: { id: 'solana', label: 'Solana', address: '', balance: '0', ready: false, logoUrl: CHAIN_LOGOS.solana, color: '#9945FF', bgColor: '#F5F0FF', borderColor: '#E9D5FF' },
  base: { id: 'base', label: 'Base', address: '', balance: '0', ready: false, logoUrl: CHAIN_LOGOS.base, color: '#0052FF', bgColor: '#EFF6FF', borderColor: '#DBEAFE' },
  stellar: { id: 'stellar', label: 'Stellar', address: '', balance: '0', ready: false, logoUrl: CHAIN_LOGOS.stellar, color: '#7C3AED', bgColor: '#F5F0FF', borderColor: '#E9D5FF' },
}

const chainIds = ['solana', 'base', 'stellar'] as const

export default function ReceivePage() {
  const { user: realPrivyUser, login } = usePrivy()
  const { getBaseWallet, getStellarKeypair, signBaseTransaction } = usePrivyChains()

  const privyUser = realPrivyUser ? mapPrivyUser(realPrivyUser) : null
  const solanaAddress = privyUser?.walletAddress || ''
  const [loggedIn, setLoggedIn] = useState(!!realPrivyUser)

  const [chains, setChains] = useState<Record<'solana' | 'base' | 'stellar', ChainInfo>>({
    solana: { ...INITIAL_CHAINS.solana, qrRef: React.createRef<HTMLDivElement | null>() },
    base: { ...INITIAL_CHAINS.base, qrRef: React.createRef<HTMLDivElement | null>() },
    stellar: { ...INITIAL_CHAINS.stellar, qrRef: React.createRef<HTMLDivElement | null>() },
  })

  const [watchStatus, setWatchStatus] = useState<Record<'base' | 'stellar', BridgeStatus>>({
    base: 'idle',
    stellar: 'idle',
  })
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>('idle')
  const [bridgeAmount, setBridgeAmount] = useState(0)
  const [bridgeTx, setBridgeTx] = useState('')
  const [selectedBridgeChain, setSelectedBridgeChain] = useState<'base' | 'stellar'>('base')
  const [showQrPanel, setShowQrPanel] = useState<'solana' | 'base' | 'stellar' | null>(null)
  const [bridgeError, setBridgeError] = useState<string | null>(null)

  const pollIntervals = useRef<Record<string, ReturnType<typeof setInterval>>>({})
  const qrGeneratedRef = useRef<Record<'solana' | 'base' | 'stellar', boolean>>({
    solana: false,
    base: false,
    stellar: false,
  })

  useEffect(() => {
    if (!loggedIn) return
    const baseWallet = getBaseWallet()
    if (baseWallet) {
      setChains((prev) => ({ ...prev, base: { ...prev.base, address: baseWallet.address, ready: true } }))
    }
    const stellarKp = getStellarKeypair()
    if (stellarKp) {
      setChains((prev) => ({ ...prev, stellar: { ...prev.stellar, address: stellarKp.publicKey(), ready: true } }))
    }
    setChains((prev) => ({ ...prev, solana: { ...prev.solana, address: solanaAddress, ready: Boolean(solanaAddress) } }))
  }, [getBaseWallet, getStellarKeypair, loggedIn, solanaAddress])

  const generateQR = useCallback((chainId: 'solana' | 'base' | 'stellar', address: string) => {
    if (qrGeneratedRef.current[chainId]) return
    const chain = chains[chainId]
    if (!chain.qrRef.current) return
    chain.qrRef.current.innerHTML = ''
    const qr = new QRCodeStyling({
      width: 200,
      height: 200,
      data: address,
      margin: 2,
      type: 'svg',
      qrOptions: { errorCorrectionLevel: 'H' },
    })
    qr.append(chain.qrRef.current!)
    qrGeneratedRef.current[chainId] = true
  }, [chains])

  useEffect(() => {
    qrGeneratedRef.current.solana = false
    qrGeneratedRef.current.base = false
    qrGeneratedRef.current.stellar = false
  }, [chains.solana.address, chains.base.address, chains.stellar.address])

  useEffect(() => {
    if (chains.solana.address) generateQR('solana', chains.solana.address)
    if (chains.base.address) generateQR('base', chains.base.address)
    if (chains.stellar.address) generateQR('stellar', chains.stellar.address)
  }, [chains.solana.address, chains.base.address, chains.stellar.address, generateQR])

  useEffect(() => {
    if (showQrPanel) {
      const chain = chains[showQrPanel]
      if (chain.address) {
        qrGeneratedRef.current[showQrPanel] = false
        generateQR(showQrPanel, chain.address)
      }
    }
  }, [showQrPanel])

  const handleLogin = useCallback(async () => {
    try {
      await login()
      setLoggedIn(true)
    } catch (e) {
      console.error('[Receive] Login failed:', e)
    }
  }, [login])

  const copyWithToast = useCallback((address: string) => {
    navigator.clipboard.writeText(address)
  }, [])

  const startWatching = useCallback((chainId: 'base' | 'stellar') => {
    setShowQrPanel(chainId)
    setWatchStatus((prev) => ({ ...prev, [chainId]: 'watching' }))
    pollIntervals.current[chainId] = setInterval(async () => {
      try {
        let balance = 0
        if (chainId === 'base') {
          balance = await getBaseUsdcBalance(chains.base.address)
        } else {
          balance = await getStellarUsdcBalance(chains.stellar.address)
        }
        if (balance && balance > 0) {
          setWatchStatus((prev) => ({ ...prev, [chainId]: 'deposit-detected' }))
          setBridgeAmount(balance)
          setSelectedBridgeChain(chainId)
          clearInterval(pollIntervals.current[chainId])
        }
      } catch (e) {
        console.error(`[Receive] Watch error on ${chainId}:`, e)
      }
    }, 10000)
  }, [chains.base.address, chains.stellar.address])

  const stopWatching = useCallback((chainId: 'base' | 'stellar') => {
    if (pollIntervals.current[chainId]) {
      clearInterval(pollIntervals.current[chainId])
      delete pollIntervals.current[chainId]
    }
    setWatchStatus((prev) => ({ ...prev, [chainId]: 'idle' }))
    if (showQrPanel === chainId) setShowQrPanel(null)
  }, [showQrPanel])

  const initiateBridge = useCallback(async () => {
    if (!chains[selectedBridgeChain].ready || watchStatus[selectedBridgeChain] !== 'deposit-detected') return
    
    setBridgeStatus('bridging')
    setBridgeError(null)
    setBridgeTx('')
    
    try {
      if (selectedBridgeChain === 'base') {
        await bridgeBaseUSDC(bridgeAmount)
      } else {
        await bridgeStellarUSDC(bridgeAmount)
      }
      setBridgeStatus('arrived')
    } catch (e: any) {
      setBridgeStatus('error')
      setBridgeError(e.message || 'Bridge failed. Please try again.')
      console.error('[Receive] Bridge failed:', e)
    }
  }, [selectedBridgeChain, bridgeAmount, chains, watchStatus])

  async function bridgeBaseUSDC(amount: number) {
    const fees = await getCctpFees(CCTP_DOMAIN.Base, CCTP_DOMAIN.Solana, { forward: true, includeRecipientSetup: true })
    const transferAmount = BigInt(Math.floor(amount * 1e6))
    const { totalAmount } = calculateCctpFees(fees, transferAmount)
    const solUsdcAta = solanaApi.getAssociatedTokenAddress(chains.solana.address)
    const mintRecipient = solanaAddressToBytes32(solUsdcAta)

    const maxFee = totalAmount - transferAmount

    const txData = encodeFunctionData({
      abi: DEPOSIT_FOR_BURN_ABI,
      functionName: 'depositForBurn',
      args: [
        transferAmount,
        CCTP_DOMAIN.Solana,
        mintRecipient,
        env.baseUsdcAddress as `0x${string}`,
        evmAddressToBytes32(env.baseMessageTransmitter),
        maxFee,
        2000,
      ],
    })

    const txHash = await signBaseTransaction({
      to: env.baseTokenMessenger as `0x${string}`,
      data: txData,
    })

    setBridgeTx(typeof txHash === 'string' ? txHash : txHash?.hash ?? '')
    setBridgeStatus('attesting')

    const attestation = await pollAttestation(CCTP_DOMAIN.Base, txHash.toString())
    if (attestation) {
      await mintOnSolana(
        CCTP_DOMAIN.Base,
        attestation.message as `0x${string}`,
        attestation.attestation as `0x${string}`,
      )
      setBridgeStatus('arrived')
    }
  }

  async function bridgeStellarUSDC(amount: number) {
    const fees = await getCctpFees(CCTP_DOMAIN.Stellar, CCTP_DOMAIN.Solana, { forward: true, includeRecipientSetup: true })
    const transferAmount = BigInt(Math.floor(amount * 1e7))
    const { totalAmount } = calculateCctpFees(fees, transferAmount)
    const solUsdcAta = solanaApi.getAssociatedTokenAddress(chains.solana.address)
    const mintRecipientBytes = bs58Decode(solUsdcAta)

    const stellarKp = getStellarKeypair()
    if (!stellarKp) throw new Error('No Stellar keypair available')

    const server = new rpc.Server(env.stellarRpcUrl)
    const account = await server.getAccount(stellarKp.publicKey())
    const contract = new Contract(env.stellarTokenMessengerMinter)

    const tx = new TransactionBuilder(account, {
      fee: '10000000',
      networkPassphrase: 'Public Global Stellar Network ; September 2015',
    })
      .addOperation(
        contract.call('deposit_for_burn', ...[
          new Address(stellarKp.publicKey()).toScVal(),
          nativeToScVal(transferAmount, { type: 'i128' }),
          nativeToScVal(CCTP_DOMAIN.Solana, { type: 'u32' }),
          xdr.ScVal.scvBytes(Buffer.from(mintRecipientBytes)),
          new Address(env.stellarUsdcSac).toScVal(),
          xdr.ScVal.scvBytes(Buffer.alloc(32)),
          nativeToScVal(totalAmount - transferAmount, { type: 'i128' }),
          nativeToScVal(2000, { type: 'u32' }),
        ])
      )
      .setTimeout(120)
      .build()

    const simulated = await server.simulateTransaction(tx)
    if (rpc.Api.isSimulationError(simulated)) {
      throw new Error(`Stellar simulation failed: ${JSON.stringify(simulated)}`)
    }

    const prepared = rpc.assembleTransaction(tx, simulated).build()
    prepared.sign(stellarKp)

    const sendResult = await server.sendTransaction(prepared)
    if (sendResult.status === 'ERROR') {
      throw new Error(`Stellar send failed: ${JSON.stringify(sendResult)}`)
    }

    let getResult = await server.getTransaction(sendResult.hash)
    while (getResult.status === 'NOT_FOUND') {
      await new Promise((resolve) => setTimeout(resolve, 2000))
      getResult = await server.getTransaction(sendResult.hash)
    }
    if (getResult.status !== 'SUCCESS') {
      throw new Error(`Stellar transaction failed: ${JSON.stringify(getResult)}`)
    }

    setBridgeTx(sendResult.hash)
    setBridgeStatus('attesting')

    const attestation = await pollAttestation(CCTP_DOMAIN.Stellar, sendResult.hash)
    if (attestation) {
      await mintOnSolana(
        CCTP_DOMAIN.Stellar,
        attestation.message as `0x${string}`,
        attestation.attestation as `0x${string}`,
      )
      setBridgeStatus('arrived')
    }
  }

  async function mintOnSolana(
    remoteDomain: number,
    messageHex: `0x${string}`,
    attestationHex: `0x${string}`,
  ) {
    const connection = new Connection(env.rpcFastUrl, 'confirmed')
    const userPubkey = new PublicKey(chains.solana.address)
    if (!chains.solana.address) throw new Error('No Solana address')

    // Find the Privy Solana wallet for signing
    const allWallets: any[] = []
    if (realPrivyUser?.wallet) allWallets.push(realPrivyUser.wallet)
    if (realPrivyUser?.linkedAccounts) {
      allWallets.push(...realPrivyUser.linkedAccounts.filter((a: any) => a.type === 'wallet'))
    }
    const solWallet = allWallets.find(
      (w: any) => w.chainType === 'solana' || (w.address && w.address === chains.solana.address)
    )
    if (!solWallet || !solWallet.signTransaction) throw new Error('No signable Solana wallet')

    const messageBytes = Buffer.from(messageHex.replace('0x', ''), 'hex')
    const attestationBytes = Buffer.from(attestationHex.replace('0x', ''), 'hex')

    const messageTransmitterProgramId = new PublicKey(env.solanaMessageTransmitter)
    const tokenMessengerMinterProgramId = new PublicKey(env.solanaTokenMessengerMinter)

    // Compute Anchor discriminator for "global:receive_message"
    const encoder = new TextEncoder()
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode('global:receive_message'))
    const discriminator = new Uint8Array(hashBuffer.slice(0, 8))

    // Borsh Vec<u8> encoding: [u32 LE length, ...bytes]
    const borshVecU8 = (buf: Buffer) => {
      const len = Buffer.alloc(4)
      len.writeUInt32LE(buf.length, 0)
      return Buffer.concat([len, buf])
    }

    const instructionData = Buffer.concat([
      Buffer.from(discriminator),
      borshVecU8(messageBytes),
      borshVecU8(attestationBytes),
    ])

    // Derive PDAs
    const domainIdBuf = Buffer.alloc(8)
    domainIdBuf.writeUInt32LE(remoteDomain, 0)

    const [tokenMessenger] = PublicKey.findProgramAddressSync(
      [Buffer.from('token_messenger')],
      tokenMessengerMinterProgramId
    )
    const [remoteTokenMessenger] = PublicKey.findProgramAddressSync(
      [Buffer.from('remote_token_messenger'), domainIdBuf],
      tokenMessengerMinterProgramId
    )
    const [tokenMinter] = PublicKey.findProgramAddressSync(
      [Buffer.from('token_minter')],
      tokenMessengerMinterProgramId
    )

    const usdcMint = new PublicKey(env.solanaUsdcMint)
    const [localToken] = PublicKey.findProgramAddressSync(
      [Buffer.from('local_token'), usdcMint.toBuffer()],
      tokenMessengerMinterProgramId
    )

    // sourceTokenInBase58: base58 of the source token address bytes
    let sourceTokenBytes: Buffer
    if (remoteDomain === CCTP_DOMAIN.Base) {
      const evmHex = env.baseUsdcAddress.replace('0x', '')
      sourceTokenBytes = Buffer.from(evmHex, 'hex')
    } else {
      sourceTokenBytes = Buffer.from(StrKey.decodeContract(env.stellarUsdcSac))
    }
    const sourceTokenBase58 = bs58Encode(sourceTokenBytes)
    const [tokenPair] = PublicKey.findProgramAddressSync(
      [Buffer.from('token_pair'), domainIdBuf, Buffer.from(sourceTokenBase58, 'utf8')],
      tokenMessengerMinterProgramId
    )

    const userAta = solanaApi.getAssociatedTokenAddress(chains.solana.address)
    const userTokenAccount = new PublicKey(userAta)

    const [custodyTokenAccount] = PublicKey.findProgramAddressSync(
      [Buffer.from('custody'), usdcMint.toBuffer()],
      tokenMessengerMinterProgramId
    )

    const [tokenProgramEventAuthority] = PublicKey.findProgramAddressSync(
      [Buffer.from('__event_authority')],
      tokenMessengerMinterProgramId
    )

    const SPL_TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')

    const remainingAccounts = [
      { pubkey: tokenMessenger, isSigner: false, isWritable: false },
      { pubkey: remoteTokenMessenger, isSigner: false, isWritable: false },
      { pubkey: tokenMinter, isSigner: false, isWritable: true },
      { pubkey: localToken, isSigner: false, isWritable: true },
      { pubkey: tokenPair, isSigner: false, isWritable: false },
      { pubkey: userTokenAccount, isSigner: false, isWritable: true },
      { pubkey: custodyTokenAccount, isSigner: false, isWritable: true },
      { pubkey: SPL_TOKEN_PROGRAM, isSigner: false, isWritable: false },
      { pubkey: tokenProgramEventAuthority, isSigner: false, isWritable: false },
      { pubkey: tokenMessengerMinterProgramId, isSigner: false, isWritable: false },
    ]

    const receiveMessageIx = {
      keys: remainingAccounts,
      programId: messageTransmitterProgramId,
      data: instructionData,
    }

    const tx = new Transaction()
    tx.add(receiveMessageIx as any)
    tx.feePayer = userPubkey
    tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash

    const signed = await solWallet.signTransaction(tx)
    const sig = await connection.sendRawTransaction(signed.serialize())
    await connection.confirmTransaction(sig, 'confirmed')
  }

  function bs58Encode(input: Uint8Array): string {
    const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
    let big = BigInt(0)
    for (const byte of input) {
      big = big * BigInt(256) + BigInt(byte)
    }
    let result = ''
    while (big > 0n) {
      const mod = big % BigInt(58)
      result = ALPHABET[Number(mod)] + result
      big = big / BigInt(58)
    }
    for (const byte of input) {
      if (byte !== 0) break
      result = '1' + result
    }
    return result
  }

  const getBaseUsdcBalance = useCallback(async (address: string): Promise<number> => {
    try {
      const res = await fetch(env.baseRpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0', id: 1, method: 'eth_call',
          params: [{ to: env.baseUsdcAddress, data: `0x70a08231000000000000000000000000${address.slice(2)}` }, 'latest'],
        }),
      })
      const data = await res.json()
      return data?.result ? parseInt(data.result, 16) / 1e6 : 0
    } catch { return 0 }
  }, [])

  const getStellarUsdcBalance = useCallback(async (address: string): Promise<number> => {
    try {
      const res = await fetch(`${env.stellarRpcUrl}/accounts/${address}`)
      const data = await res.json()
      const usdcBal = (data.balances || []).find((b: any) => b.asset_code === 'USDC')
      return usdcBal ? parseFloat(usdcBal.balance) : 0
    } catch { return 0 }
  }, [])

  if (!loggedIn) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center py-24">
        <div className="w-16 h-16 rounded-2xl bg-black flex items-center justify-center mb-6">
          <span className="text-white font-bold text-lg">Z</span>
        </div>
        <h2 className="text-2xl font-bold text-black mb-2">Welcome to your wallet</h2>
        <p className="text-gray-500 text-center max-w-sm mb-8">
          Log in to see your addresses and receive USDC from Base or Stellar.
        </p>
        <button
          onClick={handleLogin}
          className="px-6 py-3 rounded-xl bg-black text-white text-sm font-medium hover:bg-gray-800 transition-colors"
        >
          Log in
        </button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white">
      <main className="w-full px-4 py-8 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-black">Receive money</h1>
            <p className="text-sm text-gray-500 mt-1">
              Share your address. USDC sent from Base or Stellar arrives in your Solana wallet via Circle CCTP.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6 items-start">
          {/* LEFT: Supported chains table */}
          <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-black">Supported chains</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider sm:px-6">Chain</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider sm:px-6">Address</th>
                    <th className="hidden px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider sm:table-cell">Balance</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider sm:px-6">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {chainIds.map((chainId) => {
                    const chain = chains[chainId]
                    const config = CHAIN_CONFIG[chainId]
                    return (
                      <tr key={chainId} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-4 sm:px-6">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center overflow-hidden ring-1 ring-black/5" style={{ backgroundColor: config.bgColor, borderColor: config.borderColor }}>
                              <img
                                src={chain.logoUrl}
                                alt={chain.label}
                                className="w-full h-full rounded-full object-cover"
                                onError={(e) => { e.currentTarget.style.display = 'none' }}
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-black truncate">{chain.label}</p>
                              <p className="text-xs text-gray-500 capitalize truncate">{chainId} mainnet</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 sm:px-6">
                          {chain.ready ? (
                            <div className="flex items-center gap-2 min-w-0">
                              <code className="font-mono text-sm text-gray-900 bg-gray-50 px-2 py-1 rounded max-w-[8.5rem] sm:max-w-xs truncate block">
                                {chain.address}
                              </code>
                              <button
                                onClick={() => copyWithToast(chain.address)}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-black hover:bg-gray-100 transition-colors"
                                title="Copy address"
                              >
                                <Copy size={14} strokeWidth={2} />
                              </button>
                            </div>
                          ) : (
                            <span className="text-sm text-gray-400 italic">Not connected</span>
                          )}
                        </td>
                        <td className="hidden px-6 py-4 text-right sm:table-cell">
                          {chain.ready ? (
                            <span className="text-sm font-medium text-gray-900 tabular-nums">
                              {parseFloat(chain.balance).toFixed(2)} USDC
                            </span>
                          ) : (
                            <span className="text-sm text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-right sm:px-6">
                          <div className="flex items-center justify-end gap-2">
                            {chain.ready && (
                              <button
                                onClick={() => setShowQrPanel(chainId)}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-black hover:bg-gray-100 transition-colors"
                                title="Show QR code"
                              >
                                <QrCode size={14} strokeWidth={2} />
                              </button>
                            )}
                            {(chainId === 'base' || chainId === 'stellar') && chain.ready && (
                              <WatchButton
                                chainId={chainId}
                                status={watchStatus[chainId]}
                                onStart={() => startWatching(chainId)}
                                onStop={() => stopWatching(chainId)}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* RIGHT: QR Code Panel + Bridge Panel */}
          <div className="flex flex-col gap-6">
            {/* QR Code Panel - shows when watch is active or QR clicked */}
            {showQrPanel && (
              <div className="bg-white border border-gray-200 rounded-2xl p-6 animate-slide-in">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center overflow-hidden ring-1 ring-black/5" style={{ backgroundColor: CHAIN_CONFIG[showQrPanel].bgColor, borderColor: CHAIN_CONFIG[showQrPanel].borderColor }}>
                      <img
                        src={chains[showQrPanel].logoUrl}
                        alt={chains[showQrPanel].label}
                        className="w-full h-full rounded-full object-cover"
                        onError={(e) => { e.currentTarget.style.display = 'none' }}
                      />
                    </div>
                    <div>
                      <p className="font-semibold text-black">{chains[showQrPanel].label} {showQrPanel !== 'solana' ? 'Deposit Address' : 'Address'}</p>
                      <p className="text-xs text-gray-500">{watchStatus[showQrPanel as 'base' | 'stellar'] === 'watching' ? 'Watching for deposit…' : 'Scan or copy to receive'}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowQrPanel(null)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-black hover:bg-gray-100 transition-colors"
                    title="Close"
                  >
                    <RotateCcw size={14} strokeWidth={2} />
                  </button>
                </div>
                
                <div className="flex flex-col items-center gap-4">
                  <div className="w-56 h-56 rounded-xl border border-gray-100 bg-white flex items-center justify-center p-2 relative overflow-hidden">
                    <div ref={chains[showQrPanel].qrRef} className="absolute inset-0" />
                    {!chains[showQrPanel].address && (
                      <span className="text-xs text-gray-400">No address</span>
                    )}
                  </div>
                  <div className="w-full">
                    <button
                      onClick={() => copyWithToast(chains[showQrPanel].address)}
                      className="w-full py-2 px-3 rounded-lg text-sm font-medium text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition-colors flex items-center justify-center gap-2"
                    >
                      <Copy size={14} strokeWidth={2} />
                      Copy Address
                    </button>
                  </div>
                  {watchStatus[showQrPanel as 'base' | 'stellar'] === 'deposit-detected' && (
                    <div className="w-full p-3 rounded-lg bg-green-50 border border-green-100 flex items-center gap-2 text-green-700">
                      <CheckCircle size={14} strokeWidth={2} />
                      <span className="text-sm font-medium">Deposit detected! Ready to bridge.</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Bridge Panel - always visible at bottom right */}
            <div className="bg-white border border-gray-200 rounded-2xl p-6">
              <h3 className="text-lg font-bold text-black mb-4">Bridge to Solana</h3>
              <p className="text-sm text-gray-500 mb-6">
                Select the source chain, deposit USDC, then bridge to your Solana wallet.
              </p>

              <div className="space-y-4">
                {/* Chain Selector */}
                <div>
                  <label className="text-xs font-semibold text-gray-700 mb-2 block">Source Chain</label>
                  <div className="grid grid-cols-2 gap-3">
                    {(['base', 'stellar'] as const).map((chainId) => {
                      const chain = chains[chainId]
                      const config = CHAIN_CONFIG[chainId]
                      const status = watchStatus[chainId]
                      const isSelected = selectedBridgeChain === chainId
                      const isReady = chain.ready
                      
                      return (
                        <button
                          key={chainId}
                          onClick={() => {
                            if (isReady) {
                              setSelectedBridgeChain(chainId)
                              if (status === 'idle') setShowQrPanel(chainId)
                            }
                          }}
                          disabled={!isReady}
                          className={`relative p-4 rounded-xl border-2 transition-all duration-200 flex flex-col items-center gap-2 ${
                            !isReady
                              ? 'border-gray-200 bg-gray-50 cursor-not-allowed opacity-60'
                              : isSelected
                              ? 'border-black bg-gray-50'
                              : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                          }`}
                        >
                          <div className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center overflow-hidden ring-1 ring-black/5" style={{ backgroundColor: config.bgColor, borderColor: config.borderColor }}>
                            <img
                              src={chain.logoUrl}
                              alt={chain.label}
                              className="w-full h-full rounded-full object-cover"
                              onError={(e) => { e.currentTarget.style.display = 'none' }}
                            />
                          </div>
                          <span className="text-sm font-medium text-black">{chain.label}</span>
                          <span className={`text-xs ${
                            status === 'watching' ? 'text-blue-600' :
                            status === 'deposit-detected' ? 'text-green-600' :
                            'text-gray-400'
                          }`}>
                            {status === 'watching' ? 'Watching…' : status === 'deposit-detected' ? 'Ready' : 'Idle'}
                          </span>
                          {isSelected && (
                            <div className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-black flex items-center justify-center">
                              <CheckCircle size={10} strokeWidth={3} className="text-white" />
                            </div>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Amount Input */}
                <div>
                  <label className="text-xs font-semibold text-gray-700 mb-2 block">Amount (USDC)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.000001"
                      value={bridgeAmount}
                      onChange={(e) => setBridgeAmount(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 text-black focus:ring-2 focus:ring-black/10 outline-none pl-10"
                      placeholder="0.00"
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                  </div>
                  {watchStatus[selectedBridgeChain] === 'deposit-detected' && (
                    <p className="text-xs text-green-600 mt-1">Detected: {bridgeAmount.toFixed(4)} USDC</p>
                  )}
                </div>

                {/* Bridge Button */}
                <button
                  disabled={
                    !chains[selectedBridgeChain].ready || 
                    watchStatus[selectedBridgeChain] !== 'deposit-detected' ||
                    bridgeStatus === 'bridging' ||
                    bridgeStatus === 'attesting'
                  }
                  onClick={initiateBridge}
                  className={`w-full py-3 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-all duration-200 ${
                    !chains[selectedBridgeChain].ready
                      ? 'bg-gray-50 text-gray-400 border border-gray-200 cursor-not-allowed'
                      : watchStatus[selectedBridgeChain] !== 'deposit-detected'
                      ? 'bg-gray-50 text-gray-400 border border-gray-200 cursor-not-allowed'
                      : bridgeStatus === 'bridging' || bridgeStatus === 'attesting'
                      ? 'bg-gray-50 text-gray-400 border border-gray-200 cursor-not-allowed'
                      : 'bg-black text-white hover:bg-gray-900 border border-gray-200 shadow-sm'
                  }`}
                >
                  {bridgeStatus === 'bridging' && <Loader2 size={14} strokeWidth={2} className="animate-spin" />}
                  {bridgeStatus === 'attesting' && <RotateCcw size={14} strokeWidth={2} className="animate-spin" />}
                  {bridgeStatus === 'arrived' && <CheckCircle size={14} strokeWidth={2} />}
                  <span>
                    {bridgeStatus === 'bridging' ? 'Bridging…' : 
                     bridgeStatus === 'attesting' ? 'Waiting for attestation…' :
                     bridgeStatus === 'arrived' ? 'Arrived!' :
                     `Bridge ${bridgeAmount.toFixed(4)} USDC from ${CHAIN_CONFIG[selectedBridgeChain].label} → Solana`}
                  </span>
                </button>

                {/* Status Messages */}
                {bridgeStatus === 'bridging' && (
                  <div className="p-3 rounded-lg bg-blue-50 border border-blue-100 flex items-center gap-3">
                    <Loader2 size={16} strokeWidth={2} className="text-blue-600 animate-spin" />
                    <span className="text-sm text-blue-700">Burning USDC on {CHAIN_CONFIG[selectedBridgeChain].label} via Circle CCTP…</span>
                  </div>
                )}
                {bridgeStatus === 'attesting' && (
                  <div className="p-3 rounded-lg bg-yellow-50 border border-yellow-100 flex items-center gap-3">
                    <RotateCcw size={16} strokeWidth={2} className="text-yellow-600 animate-spin" />
                    <span className="text-sm text-yellow-700">Waiting for Circle attestation…</span>
                  </div>
                )}
                {bridgeStatus === 'arrived' && (
                  <div className="p-3 rounded-lg bg-green-50 border border-green-100 flex items-center gap-3">
                    <CheckCircle size={16} strokeWidth={2} className="text-green-600" />
                    <span className="text-sm text-green-700">USDC arrived in your Solana wallet!</span>
                  </div>
                )}
                {bridgeStatus === 'error' && bridgeError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-100 flex items-center gap-3">
                    <AlertCircle size={16} strokeWidth={2} className="text-red-600" />
                    <span className="text-sm text-red-700">{bridgeError}</span>
                  </div>
                )}
                {bridgeTx && (
                  <div className="mt-3 p-2 rounded-lg bg-gray-50 text-xs text-gray-600 font-mono truncate flex items-center gap-2">
                    <ExternalLink size={12} strokeWidth={2} />
                    <span>Tx: {bridgeTx}</span>
                  </div>
                )}
              </div>

              <div className="mt-6 pt-6 border-t border-gray-200">
                <p className="text-xs font-medium text-gray-700 mb-2">How it works</p>
                <ol className="text-xs text-gray-500 space-y-2 list-decimal pl-6">
                  <li>Select Base or Stellar as source chain.</li>
                  <li>Deposit USDC to the address shown (QR code opens automatically).</li>
                  <li>Click "Watch" to detect the deposit automatically.</li>
                  <li>Once detected, click "Bridge" to sign the CCTP burn.</li>
                  <li>Circle attests and mints native USDC to your Solana wallet.</li>
                </ol>
              </div>
            </div>
            </div>
        </div>
      </main>
    </div>
  )
}

function WatchButton({ 
  chainId: _chainId, 
  status, 
  onStart, 
  onStop 
}: { 
  chainId: 'base' | 'stellar'
  status: BridgeStatus
  onStart: () => void
  onStop: () => void
}) {
  if (status === 'watching') {
    return (
      <button
        onClick={onStop}
        className="w-8 h-8 rounded-lg flex items-center justify-center text-blue-600 bg-blue-50 hover:bg-blue-100 transition-colors animate-pulse"
        title="Stop watching"
      >
        <Loader2 size={14} strokeWidth={2} className="animate-spin" />
      </button>
    )
  }
  
  if (status === 'deposit-detected') {
    return (
      <button
        className="w-8 h-8 rounded-lg flex items-center justify-center text-green-600 bg-green-50"
        title="Deposit detected"
        disabled
      >
        <CheckCircle size={14} strokeWidth={2} />
      </button>
    )
  }
  
  return (
    <button
      onClick={onStart}
      className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-black hover:bg-gray-100 transition-colors"
      title="Watch for deposit"
    >
      <Download size={14} strokeWidth={2} />
    </button>
  )
}