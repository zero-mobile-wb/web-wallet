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

// Circle API: fetch burn fees for source→dest domain
export async function getCctpFees(
  sourceDomain: number,
  destDomain: number,
  options?: { forward?: boolean; includeRecipientSetup?: boolean }
) {
  const params = new URLSearchParams()
  if (options?.forward) params.set('forward', 'true')
  if (options?.includeRecipientSetup) params.set('includeRecipientSetup', 'true')

  const res = await fetch(
    `${env.circleApiBase}/v2/burn/USDC/fees/${sourceDomain}/${destDomain}?${params}`,
    {
      headers: { Authorization: `Bearer ${env.circleApiKey}`, 'Content-Type': 'application/json' },
    }
  )
  if (!res.ok) throw new Error(`Circle fees API failed: ${res.status}`)
  return res.json()
}

// Circle API: poll for attestation / message
export async function pollAttestation(
  sourceDomain: number,
  transactionHash: string,
  opts?: { intervalMs?: number; maxAttempts?: number }
) {
  const interval = opts?.intervalMs ?? 3000
  const maxAttempts = opts?.maxAttempts ?? 120 // ~6 minutes
  const url = `${env.circleApiBase}/v2/messages/${sourceDomain}?transactionHash=${encodeURIComponent(transactionHash)}`

  for (let i = 0; i < maxAttempts; i++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${env.circleApiKey}`, 'Content-Type': 'application/json' },
    })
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
    if (msg.status === 'complete') {
      return msg
    }
    if (msg.status === 'expired' || msg.status === 'failed') {
      throw new Error(`CCTP message ${msg.status}: ${msg.delayReason || ''}`)
    }
    await new Promise((r) => setTimeout(r, interval))
  }
  throw new Error('Attestation polling timed out')
}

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

// Fee calculation helper (from Circle Forwarding Service docs)
// forwardFee: fixed fee in USDC subunits (6 decimals)
// minimumFee: minimum fee in basis points (1/100 of 1%)
export function calculateCctpFees(fees: any[], transferAmount: bigint) {
  const feeData = fees[0]
  const forwardFeeRaw = Number(feeData.forwardFee?.med ?? feeData.forwardFee ?? 0)
  const forwardFee = BigInt(Math.round(forwardFeeRaw))
  const minimumFeeBps = Number(feeData.minimumFee ?? 0)
  const protocolFee = (transferAmount * BigInt(Math.round(minimumFeeBps * 100))) / BigInt(1_000_000)
  const maxFee = forwardFee + protocolFee
  const totalAmount = transferAmount + maxFee
  return { transferAmount, forwardFee, protocolFee, maxFee, totalAmount }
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
