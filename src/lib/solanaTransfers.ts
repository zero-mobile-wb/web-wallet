import { Connection, PublicKey, type TransactionInstruction } from '@solana/web3.js'
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  createAssociatedTokenAccountInstruction,
  createTransferInstruction,
  getAssociatedTokenAddress,
} from '@solana/spl-token'

export interface SplTransfer {
  mint: string
  recipient: string
  amountRaw: number
  // Optional Solana Pay reference key — added to the transfer instruction as a
  // read-only account so the payment can be looked up by reference on-chain.
  reference?: string
}

export const ATA_RENT_LAMPORTS = 2039280

export async function tokenProgramForMint(connection: Connection, mint: PublicKey): Promise<PublicKey> {
  try {
    const info = await connection.getAccountInfo(mint)
    if (info?.owner?.equals(TOKEN_2022_PROGRAM_ID)) return TOKEN_2022_PROGRAM_ID
  } catch { /* fall back to the legacy token program */ }
  return TOKEN_PROGRAM_ID
}

// Prefer the actual token account holding the balance (could be a non-ATA
// account); fall back to the canonical ATA when the RPC can't list them.
async function findSourceTokenAccount(
  connection: Connection,
  mint: PublicKey,
  owner: PublicKey,
  programId: PublicKey,
): Promise<PublicKey> {
  try {
    const res = await connection.getParsedTokenAccountsByOwner(owner, { mint })
    const accounts = (res?.value || [])
      .filter((a: any) => Number(a?.account?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0) > 0)
      .sort((a: any, b: any) =>
        Number(b?.account?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0) -
        Number(a?.account?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0))
    if (accounts[0]?.pubkey) return new PublicKey(accounts[0].pubkey)
  } catch { /* fall back to canonical ATA */ }
  return getAssociatedTokenAddress(mint, owner, false, programId)
}

export async function countMissingDestinationAtas(connection: Connection, transfers: SplTransfer[]): Promise<number> {
  let missing = 0
  for (const t of transfers) {
    const mint = new PublicKey(t.mint)
    const programId = await tokenProgramForMint(connection, mint)
    const dest = await getAssociatedTokenAddress(mint, new PublicKey(t.recipient), false, programId)
    const info = await connection.getAccountInfo(dest).catch(() => null)
    if (!info) missing += 1
  }
  return missing
}

export async function buildSplTransferInstructions(
  connection: Connection,
  owner: PublicKey,
  feePayer: PublicKey,
  transfers: SplTransfer[],
): Promise<TransactionInstruction[]> {
  const ixs: TransactionInstruction[] = []
  const programByMint = new Map<string, PublicKey>()

  for (const t of transfers) {
    const mint = new PublicKey(t.mint)
    if (!programByMint.has(t.mint)) {
      programByMint.set(t.mint, await tokenProgramForMint(connection, mint))
    }
    const programId = programByMint.get(t.mint)!
    const recipient = new PublicKey(t.recipient)
    const source = await findSourceTokenAccount(connection, mint, owner, programId)
    const dest = await getAssociatedTokenAddress(mint, recipient, false, programId)
    const destInfo = await connection.getAccountInfo(dest)
    if (!destInfo) {
      ixs.push(createAssociatedTokenAccountInstruction(feePayer, dest, recipient, mint, programId))
    }
    const ix = createTransferInstruction(source, dest, owner, t.amountRaw, [], programId)
    if (t.reference) {
      try {
        ix.keys.push({ pubkey: new PublicKey(t.reference), isSigner: false, isWritable: false })
      } catch { /* invalid reference — ignore */ }
    }
    ixs.push(ix)
  }
  return ixs
}
