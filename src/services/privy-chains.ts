/**
 * privy-chains.ts — Chain-specific wallet access and signing with Privy.
 *
 * Privy creates wallets per user across enabled chains. This module exposes:
 * - useChainWallets(): React hook for chain wallet helpers
 * - getBaseWalletInfo(): build a viem wallet client for Base (signing via Privy)
 * - getStellarAddress(): get the Stellar address from a keypair
 * - validateStellarAddress(): validate a Stellar strkey
 */

import { usePrivyChains } from '../lib/privy'
import { Keypair, StrKey } from '@stellar/stellar-sdk'

/**
 * React hook wrapper — call from components.
 */
export function useChainWallets() {
  const chains = usePrivyChains()
  return {
    getBaseWallet: chains.getBaseWallet,
    getStellarKeypair: chains.getStellarKeypair,
    signBaseTransaction: chains.signBaseTransaction,
    signSolanaTransaction: chains.signSolanaTransaction,
    signStellarTransaction: chains.signStellarTransaction,
  }
}

/** Standalone script helpers (for Node/CLI usage outside React). */

export interface BaseWalletInfo {
  address: string
}

export async function getBaseWalletInfo(baseAddress: string): Promise<BaseWalletInfo> {
  return { address: baseAddress }
}

export function getStellarAddress(keypair: Keypair): string {
  return keypair.publicKey()
}

export function validateStellarAddress(address: string): boolean {
  try {
    StrKey.decodeEd25519PublicKey(address)
    return true
  } catch {
    return false
  }
}
