import { Connection, PublicKey, Transaction, type TransactionInstruction } from '@solana/web3.js'
import {
  createAssociatedTokenAccountInstruction,
  createTransferInstruction,
  getAssociatedTokenAddress,
} from '@solana/spl-token'
import { env } from './env'
import { buildSplTransferInstructions, type SplTransfer } from './solanaTransfers'

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function koraRpc(method: string, params: Record<string, any>): Promise<any> {
  const url = env.koraRpcUrl
  if (!url) throw new Error('Gasless relayer is not configured')
  let lastErr: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
      })
      if (!res.ok) throw new Error(`Gasless relayer unavailable (${res.status})`)
      const text = await res.text()
      let data: any
      try { data = JSON.parse(text) } catch { throw new Error(`Gasless relayer returned an invalid response (${method})`) }
      if (data?.error) throw new Error(data.error.message || `Gasless relayer error (${method})`)
      return data?.result
    } catch (e) {
      lastErr = e
      if (attempt < 2) await new Promise((r) => setTimeout(r, 700 * (attempt + 1)))
    }
  }
  throw lastErr
}

// Send one or more SPL token transfers without the user needing SOL for gas.
// Kora (fee payer = treasury) covers the SOL network fee and is paid a small
// USDC fee, which is added to the transaction alongside the user's transfers.
export async function sendGaslessTransfers(opts: {
  connection: Connection
  owner: PublicKey
  transfers: SplTransfer[]
  signTransaction: (tx: Transaction) => Promise<Transaction>
}): Promise<{ signature: string; gasFeeRaw: number }> {
  const { connection, owner, transfers, signTransaction } = opts

  const [payerResult, configResult, blockhashResult] = await Promise.all([
    koraRpc('getPayerSigner', {}),
    koraRpc('getConfig', {}),
    koraRpc('getBlockhash', {}),
  ])
  const feePayerAddress: string | undefined = payerResult?.signer_address
  if (!feePayerAddress) throw new Error('Gasless relayer did not return a fee payer')
  const feePayer = new PublicKey(feePayerAddress)
  const fallbackPaymentAddress = payerResult?.payment_address || feePayerAddress
  const paymentToken = new PublicKey(
    configResult?.validation_config?.allowed_spl_paid_tokens?.[0] || env.solanaUsdcMint,
  )
  const blockhash: string | undefined = blockhashResult?.blockhash
  if (!blockhash) throw new Error('Gasless relayer did not return a blockhash')

  const userInstructions: TransactionInstruction[] = await buildSplTransferInstructions(
    connection, owner, feePayer, transfers,
  )

  // Estimate the network fee in USDC using the unsigned transaction.
  const estimateTx = new Transaction({ feePayer, recentBlockhash: blockhash })
  for (const ix of userInstructions) estimateTx.add(ix)
  const estimate = await koraRpc('estimateTransactionFee', {
    transaction: toBase64(estimateTx.serialize({ requireAllSignatures: false, verifySignatures: false })),
    fee_token: paymentToken.toBase58(),
  })
  const gasFeeRaw = Number(estimate?.fee_in_token || 0)
  const paymentDestination = new PublicKey(estimate?.payment_address || fallbackPaymentAddress)

  const finalTx = new Transaction({ feePayer, recentBlockhash: blockhash })
  for (const ix of userInstructions) finalTx.add(ix)

  if (gasFeeRaw > 0) {
    const userPaymentAta = await getAssociatedTokenAddress(paymentToken, owner)
    const payAta = await getAssociatedTokenAddress(paymentToken, paymentDestination)
    const payAtaInfo = await connection.getAccountInfo(payAta)
    if (!payAtaInfo) {
      finalTx.add(createAssociatedTokenAccountInstruction(feePayer, payAta, paymentDestination, paymentToken))
    }
    finalTx.add(createTransferInstruction(userPaymentAta, payAta, owner, gasFeeRaw))
  }

  const signed = await signTransaction(finalTx)
  const signedBase64 = toBase64(signed.serialize({ requireAllSignatures: false, verifySignatures: false }))

  let signature: string
  try {
    const signRes = await koraRpc('signTransaction', { transaction: signedBase64 })
    if (!signRes?.signed_transaction) throw new Error('Gasless relayer did not return a signed transaction')
    const raw = fromBase64(signRes.signed_transaction)
    signature = await connection.sendRawTransaction(raw, { preflightCommitment: 'confirmed' })
  } catch (e) {
    const sendRes = await koraRpc('signAndSendTransaction', { transaction: signedBase64 })
    const sig = sendRes?.signature || sendRes
    if (!sig || typeof sig !== 'string') throw e
    signature = sig
  }

  await connection.confirmTransaction(signature, 'confirmed')
  return { signature, gasFeeRaw }
}
