import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import type { ClaimSecret, Commitment } from "@ghost-links/shared";
import { ByteWriter } from "./codec.js";
import { IX } from "./discriminators.js";
import { deriveClaimPda, deriveConfigPda } from "./pda.js";

/**
 * Instruction builders. Account order MUST mirror the #[derive(Accounts)]
 * structs in programs/ghost_links/src/lib.rs exactly.
 */

export interface CreateClaimArgs {
  programId: PublicKey;
  commitment: Commitment;
  amount: bigint;
  /** unix seconds, or 0n for no expiry */
  expiresAt: bigint;
  creator: PublicKey;
  feeRecipient: PublicKey;
}

export function createSolClaimInstruction(args: CreateClaimArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.commitment, args.programId);
  const [config] = deriveConfigPda(args.programId);
  const data = new ByteWriter()
    .bytes(IX.createSolClaim)
    .fixedBytes(args.commitment, 32)
    .u64(args.amount)
    .i64(args.expiresAt)
    .build();
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: args.creator, isSigner: true, isWritable: true },
      { pubkey: config, isSigner: false, isWritable: false },
      { pubkey: claim, isSigner: false, isWritable: true },
      { pubkey: args.feeRecipient, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });
}

export interface CreateSplClaimArgs extends CreateClaimArgs {
  mint: PublicKey;
  creatorTokenAccount: PublicKey;
}

export function createSplClaimInstruction(args: CreateSplClaimArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.commitment, args.programId);
  const [config] = deriveConfigPda(args.programId);
  const escrowAta = getAssociatedTokenAddressSync(args.mint, claim, true);
  const feeAta = getAssociatedTokenAddressSync(args.mint, args.feeRecipient, true);
  const data = new ByteWriter()
    .bytes(IX.createSplClaim)
    .fixedBytes(args.commitment, 32)
    .u64(args.amount)
    .i64(args.expiresAt)
    .build();
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: args.creator, isSigner: true, isWritable: true },
      { pubkey: config, isSigner: false, isWritable: false },
      { pubkey: args.mint, isSigner: false, isWritable: false },
      { pubkey: claim, isSigner: false, isWritable: true },
      { pubkey: escrowAta, isSigner: false, isWritable: true },
      { pubkey: args.creatorTokenAccount, isSigner: false, isWritable: true },
      { pubkey: args.feeRecipient, isSigner: false, isWritable: false },
      { pubkey: feeAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });
}

export interface ClaimSolArgs {
  programId: PublicKey;
  commitment: Commitment;
  secret: ClaimSecret;
  recipient: PublicKey;
}

export function claimSolInstruction(args: ClaimSolArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.commitment, args.programId);
  const data = new ByteWriter().bytes(IX.claimSol).fixedBytes(args.secret, 32).build();
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: claim, isSigner: false, isWritable: true },
      { pubkey: args.recipient, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(data),
  });
}

export interface ClaimSplArgs {
  programId: PublicKey;
  commitment: Commitment;
  secret: ClaimSecret;
  mint: PublicKey;
  recipientTokenAccount: PublicKey;
  creator: PublicKey;
}

export function claimSplInstruction(args: ClaimSplArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.commitment, args.programId);
  const escrowAta = getAssociatedTokenAddressSync(args.mint, claim, true);
  const data = new ByteWriter().bytes(IX.claimSpl).fixedBytes(args.secret, 32).build();
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: claim, isSigner: false, isWritable: true },
      { pubkey: args.mint, isSigner: false, isWritable: false },
      { pubkey: escrowAta, isSigner: false, isWritable: true },
      { pubkey: args.recipientTokenAccount, isSigner: false, isWritable: true },
      { pubkey: args.creator, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });
}

export interface RefundSolArgs {
  programId: PublicKey;
  commitment: Commitment;
  creator: PublicKey;
}

export function refundSolInstruction(args: RefundSolArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.commitment, args.programId);
  const data = new ByteWriter().bytes(IX.refundSol).build();
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: claim, isSigner: false, isWritable: true },
      { pubkey: args.creator, isSigner: true, isWritable: true },
    ],
    data: Buffer.from(data),
  });
}

export interface RefundSplArgs {
  programId: PublicKey;
  commitment: Commitment;
  mint: PublicKey;
  creator: PublicKey;
  creatorTokenAccount: PublicKey;
}

export function refundSplInstruction(args: RefundSplArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.commitment, args.programId);
  const escrowAta = getAssociatedTokenAddressSync(args.mint, claim, true);
  const data = new ByteWriter().bytes(IX.refundSpl).build();
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: claim, isSigner: false, isWritable: true },
      { pubkey: args.mint, isSigner: false, isWritable: false },
      { pubkey: escrowAta, isSigner: false, isWritable: true },
      { pubkey: args.creatorTokenAccount, isSigner: false, isWritable: true },
      { pubkey: args.creator, isSigner: true, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });
}

// ── Admin instructions (used by deploy scripts and tests) ────────────────────

export function initializeConfigInstruction(args: {
  programId: PublicKey;
  admin: PublicKey;
  feeRecipient: PublicKey;
  protocolFeeBps: number;
  minSolLamports: bigint;
  maxSolLamports: bigint;
}): TransactionInstruction {
  const [config] = deriveConfigPda(args.programId);
  const data = new ByteWriter()
    .bytes(IX.initializeConfig)
    .u16(args.protocolFeeBps)
    .u64(args.minSolLamports)
    .u64(args.maxSolLamports)
    .build();
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: args.admin, isSigner: true, isWritable: true },
      { pubkey: config, isSigner: false, isWritable: true },
      { pubkey: args.feeRecipient, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(data),
  });
}

export function setSupportedMintInstruction(args: {
  programId: PublicKey;
  admin: PublicKey;
  mint: PublicKey;
  enabled: boolean;
}): TransactionInstruction {
  const [config] = deriveConfigPda(args.programId);
  const data = new ByteWriter()
    .bytes(IX.setSupportedMint)
    .fixedBytes(args.mint.toBytes(), 32)
    .u8(args.enabled ? 1 : 0)
    .build();
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: args.admin, isSigner: true, isWritable: false },
      { pubkey: config, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(data),
  });
}

export function updateConfigInstruction(args: {
  programId: PublicKey;
  admin: PublicKey;
  protocolFeeBps?: number;
  feeRecipient?: PublicKey;
  minSolLamports?: bigint;
  maxSolLamports?: bigint;
  paused?: boolean;
  newAdmin?: PublicKey;
}): TransactionInstruction {
  const [config] = deriveConfigPda(args.programId);
  const data = new ByteWriter()
    .bytes(IX.updateConfig)
    .option(args.protocolFeeBps, (w, v) => w.u16(v))
    .option(args.feeRecipient, (w, v) => w.fixedBytes(v.toBytes(), 32))
    .option(args.minSolLamports, (w, v) => w.u64(v))
    .option(args.maxSolLamports, (w, v) => w.u64(v))
    .option(args.paused, (w, v) => w.u8(v ? 1 : 0))
    .option(args.newAdmin, (w, v) => w.fixedBytes(v.toBytes(), 32))
    .build();
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: args.admin, isSigner: true, isWritable: false },
      { pubkey: config, isSigner: false, isWritable: true },
    ],
    data: Buffer.from(data),
  });
}
