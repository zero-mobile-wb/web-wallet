import { Connection, PublicKey, Transaction, type TransactionInstruction } from '@solana/web3.js'
import {
  createAssociatedTokenAccountInstruction,
  createTransferInstruction,
  getAssociatedTokenAddress,
} from '@solana/spl-token'
import { env } from './env'
import { ATA_RENT_LAMPORTS, buildSplTransferInstructions, type SplTransfer } from './solanaTransfers'

const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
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
      if (res.status === 429) {
        // Read-only lookups and fee estimation are safe to retry after a brief
        // backoff. Never automatically retry a submit call: it may already
        // have reached the relayer even if the response was throttled.
        if (method !== 'signAndSendTransaction' && attempt < 2) {
          const retryAfter = Number(res.headers.get('retry-after'))
          const delay = Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, 5000)
            : 900 * (attempt + 1)
          await new Promise((resolve) => setTimeout(resolve, delay))
          continue
        }
        if (method === 'signAndSendTransaction') {
          throw new Error('Kora is busy and did not return a submission result. Check this trade’s status before trying again.')
        }
        throw new Error('Kora is temporarily busy checking the network fee. Wait a few seconds, then try again. No transaction was submitted.')
      }
      if (!res.ok) throw new Error(`Gasless relayer unavailable (${res.status})`)
      const text = await res.text()
      let data: any
      try { data = JSON.parse(text) } catch { throw new Error(`Gasless relayer returned an invalid response (${method})`) }
      if (data?.error) {
        const message = String(data.error.message || `Gasless relayer error (${method})`)
        if (/too many requests|rate.?limit|429/i.test(message)) {
          if (method === 'signAndSendTransaction') {
            throw new Error('Kora is busy and did not return a submission result. Check this trade’s status before trying again.')
          }
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 900 * (attempt + 1)))
            continue
          }
          throw new Error('Kora is temporarily busy checking the network fee. Wait a few seconds, then try again. No transaction was submitted.')
        }
        if (/insufficient token payment|insufficient funds/i.test(message)) {
          throw new Error('Your USDC balance is too low to cover the trade and combined ZeroSpend/Kora fee.')
        }
        if (/fee payer cannot fund ata creation/i.test(message)) {
          throw new Error('Kora could not create a required token account because its fee-payer signer is short on SOL. The Kora fee-payer wallet needs enough SOL for the account rent and network fee; your transaction was not sent.')
        }
        throw new Error(message)
      }
      return data?.result
    } catch (e) {
      lastErr = e
      // Never retry a submission RPC error. Even a validation failure should
      // be returned as-is; retrying identical signed bytes can duplicate work
      // and hides the original failure in the server logs.
      if (method === 'signAndSendTransaction') throw e
      if (attempt < 2) await new Promise((r) => setTimeout(r, 700 * (attempt + 1)))
    }
  }
  throw lastErr
}

// Send SPL token transfers without requiring user SOL. Kora sponsors the SOL
// fee; ramp flows merge Kora's USDC-equivalent charge into their treasury-fee
// transfer so the user makes one fee transfer to the shared treasury address.
export async function sendGaslessTransfers(opts: {
  connection: Connection
  owner: PublicKey
  transfers: SplTransfer[]
  signTransaction: (tx: Transaction) => Promise<Transaction>
  onFeeEstimate?: (feeUsdc: number) => void
  koraFeeRecipient?: string
  koraFeeMint?: string
}): Promise<{ signature: string; gasFeeRaw: number }> {
  const { connection, owner, transfers, signTransaction, onFeeEstimate, koraFeeRecipient } = opts

  const [payerResult, configResult, blockhashResult] = await Promise.all([
    koraRpc('getPayerSigner', {}),
    koraRpc('getConfig', {}),
    koraRpc('getBlockhash', {}),
  ])
  const feePayerAddress: string | undefined = payerResult?.signer_address
  if (!feePayerAddress) throw new Error('Gasless relayer did not return a fee payer')
  const feePayer = new PublicKey(feePayerAddress)
  const payerBalance = await connection.getBalance(feePayer, 'confirmed').catch(() => null)
  const fallbackPaymentAddress = payerResult?.payment_address || feePayerAddress
  const paymentTokenMint = opts.koraFeeMint || env.solanaUsdcMint
  const allowedPaymentTokens: string[] = configResult?.validation_config?.allowed_spl_paid_tokens || []
  if (allowedPaymentTokens.length && !allowedPaymentTokens.includes(paymentTokenMint)) {
    throw new Error(`Kora is not configured to accept ${paymentTokenMint === USDT_MINT ? 'USDT' : 'USDC'} for network fees right now.`)
  }
  const paymentToken = new PublicKey(paymentTokenMint)
  const blockhash: string | undefined = blockhashResult?.blockhash
  if (!blockhash) throw new Error('Gasless relayer did not return a blockhash')

  const userInstructions: TransactionInstruction[] = await buildSplTransferInstructions(
    connection, owner, feePayer, transfers,
  )
  const requiredAtaRent = userInstructions.filter((instruction) =>
    instruction.programId.toBase58() === 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
  ).length * ATA_RENT_LAMPORTS

  // Estimate the network fee in the same stablecoin as the treasury fee.
  const estimateTx = new Transaction({ feePayer, recentBlockhash: blockhash })
  for (const ix of userInstructions) estimateTx.add(ix)
  const estimate = await koraRpc('estimateTransactionFee', {
    transaction: toBase64(estimateTx.serialize({ requireAllSignatures: false, verifySignatures: false })),
    fee_token: paymentToken.toBase58(),
  })
  const gasFeeRaw = Number(estimate?.fee_in_token || 0)
  const paymentDestination = new PublicKey(estimate?.payment_address || fallbackPaymentAddress)
  onFeeEstimate?.(gasFeeRaw / 1e6)

  let finalTransfers = transfers
  let combineKoraFee = false
  if (gasFeeRaw > 0 && koraFeeRecipient) {
    if (!new PublicKey(koraFeeRecipient).equals(paymentDestination)) {
      throw new Error('The ZeroSpend treasury does not match Kora’s payment address, so the gas fee cannot be combined safely.')
    }
    const feeTransferIndex = transfers.findIndex((transfer) =>
      transfer.mint === paymentToken.toBase58() && new PublicKey(transfer.recipient).equals(paymentDestination),
    )
    if (feeTransferIndex < 0) {
      throw new Error('The ZeroSpend fee transfer is missing, so Kora’s gas cost cannot be combined with it.')
    }
    finalTransfers = transfers.map((transfer, index) => index === feeTransferIndex
      ? { ...transfer, amountRaw: transfer.amountRaw + gasFeeRaw }
      : transfer)
    combineKoraFee = true
  }

  if (gasFeeRaw > 0) {
    const feeTransfers = finalTransfers
      .filter((transfer) => transfer.mint === paymentToken.toBase58())
      .reduce((total, transfer) => total + transfer.amountRaw, 0)
    const tokenAccounts = await connection.getParsedTokenAccountsByOwner(owner, { mint: paymentToken }).catch(() => null)
    if (tokenAccounts) {
      const largestAccountRaw = Math.max(0, ...tokenAccounts.value.map((account) =>
        Number(account.account.data.parsed.info.tokenAmount.amount || 0),
      ))
      if (largestAccountRaw < feeTransfers) {
        const symbol = paymentTokenMint === USDT_MINT ? 'USDT' : 'USDC'
        throw new Error(`Your ${symbol} balance is too low for the trade and combined fee. The ZeroSpend fee plus Kora gas needs ${(feeTransfers / 1e6).toFixed(6)} ${symbol}.`)
      }
    }
  }

  const finalTx = new Transaction({ feePayer, recentBlockhash: blockhash })
  const finalInstructions = combineKoraFee
    ? await buildSplTransferInstructions(connection, owner, feePayer, finalTransfers)
    : userInstructions
  for (const ix of finalInstructions) finalTx.add(ix)

  if (gasFeeRaw > 0 && !combineKoraFee) {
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

  // Let Kora submit the transaction through its configured RPC. Sending the
  // Kora-signed bytes through the browser RPC caused a second preflight
  // simulation, which was especially prone to 429s on the public RPC.
  let sendRes: any
  try {
    sendRes = await koraRpc('signAndSendTransaction', { transaction: signedBase64 })
  } catch (error: any) {
    if (/fee-payer signer is short on SOL/i.test(String(error?.message || ''))) {
      if (payerBalance !== null && payerBalance >= requiredAtaRent + 5000) {
        throw new Error(`Kora rejected ATA rent for signer ${feePayerAddress}, but the wallet RPC sees ${(payerBalance / 1e9).toFixed(6)} SOL and this transaction needs about ${(requiredAtaRent / 1e9).toFixed(6)} SOL in ATA rent. Kora’s upstream RPC or transaction validation is out of sync; no transfer was sent.`)
      }
      if (payerBalance !== null) {
        throw new Error(`Kora signer ${feePayerAddress} has ${(payerBalance / 1e9).toFixed(6)} SOL on the wallet RPC, but this transaction needs about ${((requiredAtaRent + 5000) / 1e9).toFixed(6)} SOL for token-account rent and network fees. No transfer was sent.`)
      }
      throw new Error(`Kora could not fund token-account rent. Its active fee-payer signer is ${feePayerAddress}; this address needs enough SOL for the missing account rent and transaction fee. The transaction was not sent.`)
    }
    throw error
  }
  const signature = sendRes?.signature || (typeof sendRes === 'string' ? sendRes : '')
  if (!signature) throw new Error('Gasless relayer did not return a transaction signature')

  try {
    const confirmation = await connection.confirmTransaction(signature, 'confirmed')
    if (confirmation.value.err) throw new Error(`Gasless transaction failed on-chain: ${JSON.stringify(confirmation.value.err)}`)
  } catch (e: any) {
    // Kora has already accepted and broadcast the signed transaction. If this
    // separate status lookup is rate-limited, return its signature so the UI
    // can track it instead of prompting the user to submit the transfer again.
    if (/429|too many requests|rate.?limit/i.test(String(e?.message || e))) {
      return { signature, gasFeeRaw }
    }
    throw e
  }
  return { signature, gasFeeRaw }
}
