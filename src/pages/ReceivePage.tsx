import { useCallback, useEffect, useRef, useState } from 'react'
import QRCodeStyling from 'qr-code-styling'
import { Copy, Download, QrCode, Loader2, CheckCircle, AlertCircle, RotateCcw, ExternalLink } from 'lucide-react'
import * as React from 'react'
import { usePrivy } from '@privy-io/react-auth'
import { usePrivyChains } from '../lib/privy'
import { mapPrivyUser } from '../lib/privy.tsx'
import { solanaApi } from '../services/solana'
import {
  selectCctpTransferParams,
  solanaAddressToBytes32,
  evmAddressToBytes32,
  bs58Decode,
  CCTP_DOMAIN,
  pollAttestation,
  DEPOSIT_FOR_BURN_ABI,
  ERC20_APPROVE_ABI,
  ERC20_ALLOWANCE_ABI,
} from '../services/cctp'
import { env } from '../lib/env'
import solanaLogo from '../assets/chains/solana.svg'
import baseLogo from '../assets/chains/base.svg'
import stellarLogo from '../assets/chains/stellar.svg'
import { encodeFunctionData } from 'viem'
import { PublicKey, Connection, Transaction, TransactionInstruction, SystemProgram } from '@solana/web3.js'
import { createAssociatedTokenAccountInstruction } from '@solana/spl-token'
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
  solana: solanaLogo,
  base: baseLogo,
  stellar: stellarLogo,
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
  const { getBaseWallet, getStellarKeypair, signBaseTransaction, signSolanaTransaction } = usePrivyChains()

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
    if (pollIntervals.current[chainId]) {
      clearInterval(pollIntervals.current[chainId])
      delete pollIntervals.current[chainId]
    }
    setBridgeStatus('idle')
    setBridgeError(null)
    setBridgeTx('')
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
          delete pollIntervals.current[chainId]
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
      setWatchStatus((prev) => ({ ...prev, [selectedBridgeChain]: 'idle' }))
    } catch (e: any) {
      setBridgeStatus('error')
      setBridgeError(e.message || 'Bridge failed. Please try again.')
      console.error('[Receive] Bridge failed:', e)
    }
  }, [selectedBridgeChain, bridgeAmount, chains, watchStatus])

  async function baseRpc(method: string, params: any[]) {
    const res = await fetch(env.baseRpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    const json = await res.json()
    if (json?.error) throw new Error(`Base RPC error: ${json.error.message || JSON.stringify(json.error)}`)
    return json?.result
  }

  async function waitForBaseTx(hash: string) {
    for (let i = 0; i < 240; i++) {
      const receipt = await baseRpc('eth_getTransactionReceipt', [hash])
      if (receipt) {
        if (receipt.status !== '0x1') throw new Error(`Base transaction reverted: ${hash}`)
        return receipt
      }
      await new Promise((r) => setTimeout(r, 1500))
    }
    throw new Error(`Base transaction not confirmed in time: ${hash}`)
  }

  function extractTxHash(result: any): string {
    const hash = typeof result === 'string'
      ? result
      : result?.hash ?? result?.transactionHash ?? result?.receipt?.transactionHash ?? ''
    if (!hash) throw new Error('Base transaction did not return a hash')
    return hash
  }

  async function submitStellarContractCall(
    server: rpc.Server,
    keypair: any,
    contractId: string,
    method: string,
    args: any[],
  ): Promise<string> {
    const account = await server.getAccount(keypair.publicKey())
    const contract = new Contract(contractId)
    const tx = new TransactionBuilder(account, {
      fee: '10000000',
      networkPassphrase: 'Public Global Stellar Network ; September 2015',
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(120)
      .build()

    const simulated = await server.simulateTransaction(tx)
    if (rpc.Api.isSimulationError(simulated)) {
      throw new Error(`Stellar simulation failed: ${JSON.stringify(simulated)}`)
    }

    const prepared = rpc.assembleTransaction(tx, simulated).build()
    prepared.sign(keypair)

    const sendResult = await server.sendTransaction(prepared)
    if (sendResult.status === 'ERROR') {
      throw new Error(`Stellar send failed: ${JSON.stringify(sendResult)}`)
    }

    const started = Date.now()
    let getResult = await server.getTransaction(sendResult.hash)
    while (getResult.status === 'NOT_FOUND' && Date.now() - started < 120000) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
      getResult = await server.getTransaction(sendResult.hash)
    }
    if (getResult.status !== 'SUCCESS') {
      throw new Error(`Stellar transaction failed: ${JSON.stringify(getResult)}`)
    }
    return sendResult.hash
  }

  async function bridgeBaseUSDC(amount: number) {
    if (!chains.base.address) throw new Error('No Base wallet available')
    const transferAmount = BigInt(Math.floor(amount * 1e6))
    if (transferAmount <= 0n) throw new Error('Amount must be greater than 0')

    const { maxFee, minFinalityThreshold } = await selectCctpTransferParams(
      CCTP_DOMAIN.Base, CCTP_DOMAIN.Solana, transferAmount
    )
    const solUsdcAta = solanaApi.getAssociatedTokenAddress(chains.solana.address)
    const mintRecipient = solanaAddressToBytes32(solUsdcAta)
    const zeroCaller = '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`

    // Approve TokenMessengerV2 to burn the user's Base USDC if allowance is insufficient.
    const allowanceData = encodeFunctionData({
      abi: ERC20_ALLOWANCE_ABI,
      functionName: 'allowance',
      args: [chains.base.address as `0x${string}`, env.baseTokenMessenger as `0x${string}`],
    })
    const allowanceHex = await baseRpc('eth_call', [{ to: env.baseUsdcAddress, data: allowanceData }, 'latest'])
    const allowance = allowanceHex ? BigInt(allowanceHex) : 0n
    if (allowance < transferAmount) {
      const approveRes = await signBaseTransaction({
        to: env.baseUsdcAddress,
        data: encodeFunctionData({
          abi: ERC20_APPROVE_ABI,
          functionName: 'approve',
          args: [env.baseTokenMessenger as `0x${string}`, transferAmount],
        }),
      })
      await waitForBaseTx(extractTxHash(approveRes))
    }

    const txData = encodeFunctionData({
      abi: DEPOSIT_FOR_BURN_ABI,
      functionName: 'depositForBurn',
      args: [
        transferAmount,
        CCTP_DOMAIN.Solana,
        mintRecipient,
        env.baseUsdcAddress as `0x${string}`,
        zeroCaller,
        maxFee,
        minFinalityThreshold,
      ],
    })

    const depositRes = await signBaseTransaction({
      to: env.baseTokenMessenger as `0x${string}`,
      data: txData,
    })
    const hash = extractTxHash(depositRes)
    setBridgeTx(hash)
    await waitForBaseTx(hash)
    setBridgeStatus('attesting')

    const attestation = await pollAttestation(CCTP_DOMAIN.Base, hash)
    if (!attestation?.message || !attestation?.attestation) {
      throw new Error('Circle attestation is missing message data')
    }
    await mintOnSolana(
      CCTP_DOMAIN.Base,
      attestation.message as `0x${string}`,
      attestation.attestation as `0x${string}`,
    )
    setBridgeStatus('arrived')
  }

  async function bridgeStellarUSDC(amount: number) {
    const transferAmount = BigInt(Math.floor(amount * 1e7))
    if (transferAmount <= 0n) throw new Error('Amount must be greater than 0')

    const { maxFee, minFinalityThreshold } = await selectCctpTransferParams(
      CCTP_DOMAIN.Stellar, CCTP_DOMAIN.Solana, transferAmount
    )
    const solUsdcAta = solanaApi.getAssociatedTokenAddress(chains.solana.address)
    const mintRecipientBytes = bs58Decode(solUsdcAta)

    const stellarKp = getStellarKeypair()
    if (!stellarKp) throw new Error('No Stellar keypair available')

    const server = new rpc.Server(env.stellarRpcUrl)

    // 1. Approve TokenMessengerMinter to spend the user's Stellar USDC SAC
    const latestLedger = await server.getLatestLedger()
    const expirationLedger = latestLedger.sequence + 100000
    await submitStellarContractCall(server, stellarKp, env.stellarUsdcSac, 'approve', [
      new Address(stellarKp.publicKey()).toScVal(),
      new Address(env.stellarTokenMessengerMinter).toScVal(),
      nativeToScVal(transferAmount, { type: 'i128' }),
      nativeToScVal(expirationLedger, { type: 'u32' }),
    ])

    // 2. deposit_for_burn on Stellar CCTP TokenMessengerMinterV2
    const hash = await submitStellarContractCall(server, stellarKp, env.stellarTokenMessengerMinter, 'deposit_for_burn', [
      new Address(stellarKp.publicKey()).toScVal(),
      nativeToScVal(transferAmount, { type: 'i128' }),
      nativeToScVal(CCTP_DOMAIN.Solana, { type: 'u32' }),
      xdr.ScVal.scvBytes(Buffer.from(mintRecipientBytes)),
      new Address(env.stellarUsdcSac).toScVal(),
      xdr.ScVal.scvBytes(Buffer.alloc(32)),
      nativeToScVal(maxFee, { type: 'i128' }),
      nativeToScVal(minFinalityThreshold, { type: 'u32' }),
    ])
    setBridgeTx(hash)
    setBridgeStatus('attesting')

    const attestation = await pollAttestation(CCTP_DOMAIN.Stellar, hash)
    if (!attestation?.message || !attestation?.attestation) {
      throw new Error('Circle attestation is missing message data')
    }
    await mintOnSolana(
      CCTP_DOMAIN.Stellar,
      attestation.message as `0x${string}`,
      attestation.attestation as `0x${string}`,
    )
    setBridgeStatus('arrived')
  }

  async function mintOnSolana(
    remoteDomain: number,
    messageHex: `0x${string}`,
    attestationHex: `0x${string}`,
  ) {
    if (!chains.solana.address) throw new Error('No Solana address')
    const connection = new Connection(env.rpcFastUrl, 'confirmed')
    const userPubkey = new PublicKey(chains.solana.address)

    const messageBytes = Buffer.from(messageHex.replace('0x', ''), 'hex')
    const attestationBytes = Buffer.from(attestationHex.replace('0x', ''), 'hex')
    if (messageBytes.length < 44) throw new Error('Invalid CCTP message')

    const messageTransmitterProgramId = new PublicKey(env.solanaMessageTransmitter)
    const tokenMessengerMinterProgramId = new PublicKey(env.solanaTokenMessengerMinter)
    const usdcMint = new PublicKey(env.solanaUsdcMint)

    // Anchor discriminator for global:receive_message (from Circle's v2 IDL)
    const discriminator = Buffer.from([38, 144, 127, 225, 31, 225, 238, 25])
    const borshVecU8 = (buf: Buffer) => {
      const len = Buffer.alloc(4)
      len.writeUInt32LE(buf.length, 0)
      return Buffer.concat([len, buf])
    }
    const instructionData = Buffer.concat([
      discriminator,
      borshVecU8(messageBytes),
      borshVecU8(attestationBytes),
    ])

    const remoteDomainStr = String(remoteDomain)
    const nonce = messageBytes.subarray(12, 44)

    // Top-level accounts for message_transmitter_v2.receive_message
    const [authorityPda] = PublicKey.findProgramAddressSync(
      [Buffer.from('message_transmitter_authority'), tokenMessengerMinterProgramId.toBuffer()],
      messageTransmitterProgramId
    )
    const [messageTransmitterAccount] = PublicKey.findProgramAddressSync(
      [Buffer.from('message_transmitter')],
      messageTransmitterProgramId
    )
    const [usedNonce] = PublicKey.findProgramAddressSync(
      [Buffer.from('used_nonce'), nonce],
      messageTransmitterProgramId
    )
    const [mtEventAuthority] = PublicKey.findProgramAddressSync(
      [Buffer.from('__event_authority')],
      messageTransmitterProgramId
    )

    // Remaining accounts for token_messenger_minter_v2.handle_receive_*_message
    const [tokenMessenger] = PublicKey.findProgramAddressSync(
      [Buffer.from('token_messenger')],
      tokenMessengerMinterProgramId
    )
    const [remoteTokenMessenger] = PublicKey.findProgramAddressSync(
      [Buffer.from('remote_token_messenger'), Buffer.from(remoteDomainStr, 'utf8')],
      tokenMessengerMinterProgramId
    )
    const [tokenMinter] = PublicKey.findProgramAddressSync(
      [Buffer.from('token_minter')],
      tokenMessengerMinterProgramId
    )
    const [localToken] = PublicKey.findProgramAddressSync(
      [Buffer.from('local_token'), usdcMint.toBuffer()],
      tokenMessengerMinterProgramId
    )

    let remoteTokenBytes: Buffer
    if (remoteDomain === CCTP_DOMAIN.Base) {
      remoteTokenBytes = Buffer.from(evmAddressToBytes32(env.baseUsdcAddress).slice(2), 'hex')
    } else if (remoteDomain === CCTP_DOMAIN.Stellar) {
      remoteTokenBytes = Buffer.from(StrKey.decodeContract(env.stellarUsdcSac))
    } else {
      throw new Error(`Unsupported CCTP source domain: ${remoteDomain}`)
    }
    const [tokenPair] = PublicKey.findProgramAddressSync(
      [Buffer.from('token_pair'), Buffer.from(remoteDomainStr, 'utf8'), remoteTokenBytes],
      tokenMessengerMinterProgramId
    )

    const [custodyTokenAccount] = PublicKey.findProgramAddressSync(
      [Buffer.from('custody'), usdcMint.toBuffer()],
      tokenMessengerMinterProgramId
    )
    const [tmmEventAuthority] = PublicKey.findProgramAddressSync(
      [Buffer.from('__event_authority')],
      tokenMessengerMinterProgramId
    )

    const userTokenAccount = new PublicKey(solanaApi.getAssociatedTokenAddress(chains.solana.address))

    // fee_recipient lives at offset 109..141 of the TokenMessenger account:
    // 8-byte discriminator + denylister/owner/pending_owner (3×32) + u32 + u8.
    const tokenMessengerInfo = await connection.getAccountInfo(tokenMessenger)
    if (!tokenMessengerInfo || tokenMessengerInfo.data.length < 141) {
      throw new Error('Could not read CCTP TokenMessenger account')
    }
    const feeRecipient = new PublicKey(tokenMessengerInfo.data.subarray(109, 141))
    const feeRecipientTokenAccount = new PublicKey(
      solanaApi.getAssociatedTokenAddress(feeRecipient.toBase58())
    )

    const SPL_TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')

    const keys = [
      { pubkey: userPubkey, isSigner: true, isWritable: true }, // payer
      { pubkey: userPubkey, isSigner: true, isWritable: false }, // caller
      { pubkey: authorityPda, isSigner: false, isWritable: false },
      { pubkey: messageTransmitterAccount, isSigner: false, isWritable: false },
      { pubkey: usedNonce, isSigner: false, isWritable: true },
      { pubkey: tokenMessengerMinterProgramId, isSigner: false, isWritable: false }, // receiver
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: mtEventAuthority, isSigner: false, isWritable: false },
      { pubkey: messageTransmitterProgramId, isSigner: false, isWritable: false },
      // remaining accounts (order required by Circle's handler)
      { pubkey: tokenMessenger, isSigner: false, isWritable: false },
      { pubkey: remoteTokenMessenger, isSigner: false, isWritable: false },
      { pubkey: tokenMinter, isSigner: false, isWritable: true },
      { pubkey: localToken, isSigner: false, isWritable: true },
      { pubkey: tokenPair, isSigner: false, isWritable: false },
      { pubkey: feeRecipientTokenAccount, isSigner: false, isWritable: true },
      { pubkey: userTokenAccount, isSigner: false, isWritable: true },
      { pubkey: custodyTokenAccount, isSigner: false, isWritable: true },
      { pubkey: SPL_TOKEN_PROGRAM, isSigner: false, isWritable: false },
      { pubkey: tmmEventAuthority, isSigner: false, isWritable: false },
      { pubkey: tokenMessengerMinterProgramId, isSigner: false, isWritable: false },
    ]

    const receiveMessageIx = new TransactionInstruction({
      keys,
      programId: messageTransmitterProgramId,
      data: instructionData,
    })

    const tx = new Transaction()
    const userAtaInfo = await connection.getAccountInfo(userTokenAccount)
    if (!userAtaInfo) {
      tx.add(createAssociatedTokenAccountInstruction(userPubkey, userTokenAccount, userPubkey, usdcMint))
    }
    tx.add(receiveMessageIx)
    tx.feePayer = userPubkey
    tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash

    const signed = await signSolanaTransaction(tx)
    const sig = await connection.sendRawTransaction(signed.serialize())
    await connection.confirmTransaction(sig, 'confirmed')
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
      const res = await fetch(`${env.stellarHorizonUrl}/accounts/${address}`)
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
                    return (
                      <tr key={chainId} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-4 sm:px-6">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-white border border-gray-200 overflow-hidden">
                              <img
                                src={chain.logoUrl}
                                alt={chain.label}
                                className="w-full h-full object-contain p-1.5"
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
                    <div className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-white border border-gray-200 overflow-hidden">
                      <img
                        src={chains[showQrPanel].logoUrl}
                        alt={chains[showQrPanel].label}
                        className="w-full h-full object-contain p-1.5"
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
                          <div className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-white border border-gray-200 overflow-hidden">
                            <img
                              src={chain.logoUrl}
                              alt={chain.label}
                              className="w-full h-full object-contain p-1.5"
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
                    bridgeStatus === 'attesting' ||
                    bridgeStatus === 'arrived'
                  }
                  onClick={initiateBridge}
                  className={`w-full py-3 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-all duration-200 ${
                    !chains[selectedBridgeChain].ready
                      ? 'bg-gray-50 text-gray-400 border border-gray-200 cursor-not-allowed'
                      : watchStatus[selectedBridgeChain] !== 'deposit-detected'
                      ? 'bg-gray-50 text-gray-400 border border-gray-200 cursor-not-allowed'
                      : bridgeStatus === 'bridging' || bridgeStatus === 'attesting' || bridgeStatus === 'arrived'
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