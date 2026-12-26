import { env } from '../lib/env'

// CCTP domain IDs (Circle-assigned)
export const CCTP_DOMAIN = {
  Ethereum: 0,
  Solana: 5,
  Base: 6,
  Stellar: 27,
} as const

// Circle Forwarding Service hook data: "cctp-forward" + version 0 + length 0 (32 bytes)
export const FORWARDING_SERVICE_HOOK_DATA =
  '0x636374702d666f72776172640000000000000000000000000000000000000000'

// Circle Iris API: fetch burn fee schedule for source→dest domain.
// Returns an array of tiers: [{ finalityThreshold, minimumFee }, ...].
export async function getCctpFees(sourceDomain: number, destDomain: number) {
  const res = await fetch(
    `${env.circleApiBase}/v2/burn/usdc/fees/${sourceDomain}/${destDomain}`,
    { headers: { Accept: 'application/json' } }
  )
  if (!res.ok) throw new Error(`Circle fees API failed: ${res.status}`)
  return res.json()
}

/**
 * Pick the CCTP v2 fee/finality parameters for a transfer.
 * Prefers the fast tier (finalityThreshold 1000) with the fee ceil(amount * bps / 10000);
 * falls back to the free standard tier (2000, maxFee 0) if fees can't be fetched.
 */
export async function selectCctpTransferParams(
  sourceDomain: number,
  destDomain: number,
  transferAmount: bigint,
): Promise<{ maxFee: bigint; minFinalityThreshold: number }> {
  try {
    const tiers = await getCctpFees(sourceDomain, destDomain)
    const fast = Array.isArray(tiers)
      ? tiers.find((t: any) => Number(t?.finalityThreshold) === 1000)
      : null
    if (!fast) return { maxFee: 0n, minFinalityThreshold: 2000 }
    const bps = Number(fast.minimumFee ?? 0)
    if (!Number.isFinite(bps) || bps < 0) return { maxFee: 0n, minFinalityThreshold: 2000 }
    // bps may be fractional (e.g. 1.3). Scale by 1e4 to keep integer math:
    // maxFee = ceil(amount * bps / 10000) = ceil(amount * (bps*1e4) / 1e8)
    const bpsScaled = BigInt(Math.round(bps * 1e4))
    const maxFee = bpsScaled > 0n
      ? (transferAmount * bpsScaled + 99_999_999n) / 100_000_000n
      : 0n
    return { maxFee, minFinalityThreshold: 1000 }
  } catch {
    return { maxFee: 0n, minFinalityThreshold: 2000 }
  }
}

// Circle API: poll for attestation / message
export async function pollAttestation(
  sourceDomain: number,
  transactionHash: string,
  opts?: { intervalMs?: number; maxAttempts?: number }
) {
  const interval = opts?.intervalMs ?? 5000
  const maxAttempts = opts?.maxAttempts ?? 240 // ~20 minutes (finalized fallback can be slow)
  const url = `${env.circleApiBase}/v2/messages/${sourceDomain}?transactionHash=${encodeURIComponent(transactionHash)}`
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (env.circleApiKey) headers.Authorization = `Bearer ${env.circleApiKey}`

  for (let i = 0; i < maxAttempts; i++) {
    const res = await fetch(url, { headers })
    if (!res.ok) {
      if (res.status === 404) {
        await new Promise((r) => setTimeout(r, interval))
        continue
      }
      throw new Error(`Attestation API failed: ${res.status}`)
    }
    const data = await res.json()
    const msg = data.messages?.[0]
    if (!msg) {
      await new Promise((r) => setTimeout(r, interval))
      continue
    }
    if (msg.status === 'expired' || msg.status === 'failed') {
      throw new Error(`CCTP message ${msg.status}: ${msg.delayReason || ''}`)
    }
    const ready = msg.status === 'complete' ||
      (msg.message && msg.attestation && msg.attestation !== 'PENDING')
    if (ready) return msg
    await new Promise((r) => setTimeout(r, interval))
  }
  throw new Error('Attestation polling timed out')
}

export const ERC20_APPROVE_ABI = [
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
] as const

export const ERC20_ALLOWANCE_ABI = [
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const

// Build bytes32 from a Solana public key (base58 → 32 bytes hex)
export function solanaAddressToBytes32(solanaAddress: string): `0x${string}` {
  const bytes = bs58Decode(solanaAddress)
  if (bytes.length !== 32) throw new Error('Solana address must decode to 32 bytes')
  return `0x${Buffer.from(bytes).toString('hex')}` as `0x${string}`
}

// Build bytes32 from an EVM address (left-pad 20 bytes to 32)
export function evmAddressToBytes32(evmAddress: string): `0x${string}` {
  const hex = evmAddress.startsWith('0x') ? evmAddress.slice(2) : evmAddress
  return `0x${'0'.repeat(24)}${hex}` as `0x${string}`
}

// Minimal base58 decode (no external dep needed for this one helper)
export function bs58Decode(input: string): Uint8Array {
  const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  let big = BigInt(0)
  for (const ch of input) {
    const idx = ALPHABET.indexOf(ch)
    if (idx === -1) throw new Error(`Invalid base58 character: ${ch}`)
    big = big * BigInt(58) + BigInt(idx)
  }
  let hex = big.toString(16)
  if (hex.length % 2) hex = '0' + hex
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  let leadingZeros = 0
  for (const ch of input) {
    if (ch === '1') leadingZeros++
    else break
  }
  const out = new Uint8Array(leadingZeros + bytes.length)
  out.set(bytes, leadingZeros)
  return out
}

// Fee calculation helper (Circle CCTP v2 / Iris fee schedule)
// fees: array of { finalityThreshold, minimumFee } where minimumFee is in bps
export function calculateCctpFees(fees: any, transferAmount: bigint, minFinalityThreshold = 1000) {
  const list = Array.isArray(fees) ? fees : []
  const tier = list.find((f: any) => Number(f?.finalityThreshold) === minFinalityThreshold) || list[0] || {}
  const bps = Number(tier.minimumFee ?? 0)
  const bpsScaled = Number.isFinite(bps) && bps > 0 ? BigInt(Math.round(bps * 1e4)) : 0n
  const protocolFee = bpsScaled > 0n
    ? (transferAmount * bpsScaled + 99_999_999n) / 100_000_000n
    : 0n
  return { transferAmount, protocolFee, maxFee: protocolFee, totalAmount: transferAmount }
}

// TokenMessengerV2 depositForBurn ABI (EVM)
export const DEPOSIT_FOR_BURN_ABI = [
  {
    type: 'function',
    name: 'depositForBurn',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'amount', type: 'uint256' },
      { name: 'destinationDomain', type: 'uint32' },
      { name: 'mintRecipient', type: 'bytes32' },
      { name: 'burnToken', type: 'address' },
      { name: 'destinationCaller', type: 'bytes32' },
      { name: 'maxFee', type: 'uint256' },
      { name: 'minFinalityThreshold', type: 'uint32' },
    ],
    outputs: [],
  },
] as const

// MessageTransmitterV2 receiveMessage ABI (EVM)
export const RECEIVE_MESSAGE_ABI = [
  {
    type: 'function',
    name: 'receiveMessage',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'message', type: 'bytes' },
      { name: 'attestation', type: 'bytes' },
    ],
    outputs: [],
  },
] as const

// TokenMessengerV2 depositForBurnWithHook ABI (EVM)
export const DEPOSIT_FOR_BURN_WITH_HOOK_ABI = [
  {
    type: 'function',
    name: 'depositForBurnWithHook',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'amount', type: 'uint256' },
      { name: 'destinationDomain', type: 'uint32' },
      { name: 'mintRecipient', type: 'bytes32' },
      { name: 'burnToken', type: 'address' },
      { name: 'destinationCaller', type: 'bytes32' },
      { name: 'maxFee', type: 'uint256' },
      { name: 'minFinalityThreshold', type: 'uint32' },
      { name: 'hookData', type: 'bytes' },
    ],
    outputs: [],
  },
] as const
