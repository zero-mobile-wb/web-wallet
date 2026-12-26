import { Connection, PublicKey, Transaction } from '@solana/web3.js'
import { env } from './env'
import { ATA_RENT_LAMPORTS, buildSplTransferInstructions, countMissingDestinationAtas, type SplTransfer } from './solanaTransfers'
import { sendGaslessTransfers } from './kora'

export interface ParsedSolanaPay {
  recipient: string
  amountUsdc: number
  splToken: string
  reference: string | null
  label: string | null
  message: string | null
  memo: string | null
  raw: string
}

function validPubkey(value: string): boolean {
  try { new PublicKey(value); return true } catch { return false }
}

// Parse a Solana Pay transfer URL: solana:<recipient>?amount=..&spl-token=..&reference=..
export function parseSolanaPayUrl(raw: string): ParsedSolanaPay | null {
  const text = String(raw || '').trim()
  if (!/^solana:/i.test(text)) return null
  const rest = text.slice(7)
  const qIndex = rest.indexOf('?')
  const recipientPart = qIndex === -1 ? rest : rest.slice(0, qIndex)
  const query = qIndex === -1 ? '' : rest.slice(qIndex + 1)
  let recipient = recipientPart
  try { recipient = decodeURIComponent(recipientPart) } catch { /* keep raw */ }
  if (!validPubkey(recipient)) return null

  const params = new URLSearchParams(query)
  const amount = Number(params.get('amount'))
  if (!Number.isFinite(amount) || amount <= 0) return null
  const splToken = params.get('spl-token') || env.solanaUsdcMint
  if (splToken !== env.solanaUsdcMint) return null
  const reference = params.get('reference') || null
  if (reference && !validPubkey(reference)) return null

  return {
    recipient,
    amountUsdc: amount,
    splToken,
    reference,
    label: params.get('label') || null,
    message: params.get('message') || null,
    memo: params.get('memo') || null,
    raw: text,
  }
}

// Pay a Solana Pay USDC request using the user's wallet. Includes the reference
// key in the transfer so the server can verify the payment on-chain. Uses Kora
// gasless when the wallet has no SOL for fees.
export async function paySolanaPay(params: {
  connection: Connection
  owner: PublicKey
  recipient: string
  amountUsdc: number
  reference?: string | null
  signTransaction: (tx: Transaction) => Promise<Transaction>
}): Promise<{ signature: string }> {
  const { connection, owner, recipient, amountUsdc, reference, signTransaction } = params
  const transfers: SplTransfer[] = [{
    mint: env.solanaUsdcMint,
    recipient,
    amountRaw: Math.round(amountUsdc * 1e6),
    ...(reference ? { reference } : {}),
  }]

  const missingAtas = await countMissingDestinationAtas(connection, transfers)
  const solBalance = await connection.getBalance(owner).catch(() => 0)
  const neededLamports = 5000 + missingAtas * ATA_RENT_LAMPORTS

  let signature: string
  if (solBalance < neededLamports) {
    const res = await sendGaslessTransfers({ connection, owner, transfers, signTransaction })
    signature = res.signature
  } else {
    const tx = new Transaction()
    for (const ix of await buildSplTransferInstructions(connection, owner, owner, transfers)) tx.add(ix)
    tx.feePayer = owner
    tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash
    const signed = await signTransaction(tx)
    signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true })
    await connection.confirmTransaction(signature, 'confirmed')
  }
  return { signature }
}
