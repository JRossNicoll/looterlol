import {
  Ed25519Program,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import type { ClaimMessage } from "@ghost-links/shared";
import { ByteWriter } from "./codec.js";
import { IX } from "./discriminators.js";
import { deriveClaimPda, deriveConfigPda } from "./pda.js";

/**
 * Instruction builders. Account order MUST mirror the #[derive(Accounts)]
 * structs in programs/ghost_links/src/lib.rs exactly — pinned by the
 * SDK-versus-IDL drift test (test/idl-drift.test.ts).
 */

export interface CreateClaimArgs {
  programId: PublicKey;
  bearerPubkey: PublicKey;
  nonce: bigint;
  amount: bigint;
  /** unix seconds; MUST be in the future and within the protocol maximum. */
  expiresAt: bigint;
  creator: PublicKey;
  feeRecipient: PublicKey;
}

function createClaimData(disc: Uint8Array, args: CreateClaimArgs): Uint8Array {
  return new ByteWriter()
    .bytes(disc)
    .fixedBytes(args.bearerPubkey.toBytes(), 32)
    .u64(args.nonce)
    .u64(args.amount)
    .i64(args.expiresAt)
    .build();
}

export function createSolClaimInstruction(args: CreateClaimArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.bearerPubkey, args.programId);
  const [config] = deriveConfigPda(args.programId);
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: args.creator, isSigner: true, isWritable: true },
      { pubkey: config, isSigner: false, isWritable: false },
      { pubkey: claim, isSigner: false, isWritable: true },
      { pubkey: args.feeRecipient, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(createClaimData(IX.createSolClaim, args)),
  });
}

export interface CreateSplClaimArgs extends CreateClaimArgs {
  mint: PublicKey;
  creatorTokenAccount: PublicKey;
}

export function createSplClaimInstruction(args: CreateSplClaimArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.bearerPubkey, args.programId);
  const [config] = deriveConfigPda(args.programId);
  const escrowAta = getAssociatedTokenAddressSync(args.mint, claim, true);
  const feeAta = getAssociatedTokenAddressSync(args.mint, args.feeRecipient, true);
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
    data: Buffer.from(createClaimData(IX.createSplClaim, args)),
  });
}

/**
 * The Ed25519 verification instruction that must DIRECTLY precede the claim
 * instruction. instructionIndex is u16::MAX ("this instruction") so the
 * reference stays valid wherever the pair sits in the transaction.
 */
export function ed25519VerifyInstruction(args: {
  bearerPubkey: PublicKey;
  message: ClaimMessage;
  signature: Uint8Array;
}): TransactionInstruction {
  if (args.signature.length !== 64) throw new Error("signature must be 64 bytes");
  return Ed25519Program.createInstructionWithPublicKey({
    publicKey: args.bearerPubkey.toBytes(),
    message: args.message,
    signature: args.signature,
    instructionIndex: 0xffff,
  });
}

export interface ClaimSolArgs {
  programId: PublicKey;
  bearerPubkey: PublicKey;
  creator: PublicKey;
  recipient: PublicKey;
}

export function claimSolInstruction(args: ClaimSolArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.bearerPubkey, args.programId);
  const [config] = deriveConfigPda(args.programId);
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: config, isSigner: false, isWritable: false },
      { pubkey: claim, isSigner: false, isWritable: true },
      { pubkey: args.creator, isSigner: false, isWritable: true },
      { pubkey: args.recipient, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(new ByteWriter().bytes(IX.claimSol).build()),
  });
}

export interface ClaimSplArgs {
  programId: PublicKey;
  bearerPubkey: PublicKey;
  mint: PublicKey;
  recipientTokenAccount: PublicKey;
  creator: PublicKey;
}

export function claimSplInstruction(args: ClaimSplArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.bearerPubkey, args.programId);
  const [config] = deriveConfigPda(args.programId);
  const escrowAta = getAssociatedTokenAddressSync(args.mint, claim, true);
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: config, isSigner: false, isWritable: false },
      { pubkey: claim, isSigner: false, isWritable: true },
      { pubkey: args.mint, isSigner: false, isWritable: false },
      { pubkey: escrowAta, isSigner: false, isWritable: true },
      { pubkey: args.recipientTokenAccount, isSigner: false, isWritable: true },
      { pubkey: args.creator, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(new ByteWriter().bytes(IX.claimSpl).build()),
  });
}

export interface RefundSolArgs {
  programId: PublicKey;
  bearerPubkey: PublicKey;
  creator: PublicKey;
}

export function refundSolInstruction(args: RefundSolArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.bearerPubkey, args.programId);
  return new TransactionInstruction({
    programId: args.programId,
    keys: [
      { pubkey: claim, isSigner: false, isWritable: true },
      { pubkey: args.creator, isSigner: true, isWritable: true },
    ],
    data: Buffer.from(new ByteWriter().bytes(IX.refundSol).build()),
  });
}

export interface RefundSplArgs {
  programId: PublicKey;
  bearerPubkey: PublicKey;
  mint: PublicKey;
  creator: PublicKey;
  creatorTokenAccount: PublicKey;
}

export function refundSplInstruction(args: RefundSplArgs): TransactionInstruction {
  const [claim] = deriveClaimPda(args.bearerPubkey, args.programId);
  const escrowAta = getAssociatedTokenAddressSync(args.mint, claim, true);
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
    data: Buffer.from(new ByteWriter().bytes(IX.refundSpl).build()),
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
  maxClaimLifetimeSeconds: bigint;
  /** Genesis hash of the target cluster (Connection.getGenesisHash). */
  genesisHash: Uint8Array;
}): TransactionInstruction {
  const [config] = deriveConfigPda(args.programId);
  const data = new ByteWriter()
    .bytes(IX.initializeConfig)
    .u16(args.protocolFeeBps)
    .u64(args.minSolLamports)
    .u64(args.maxSolLamports)
    .i64(args.maxClaimLifetimeSeconds)
    .fixedBytes(args.genesisHash, 32)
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
  maxClaimLifetimeSeconds?: bigint;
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
    .option(args.maxClaimLifetimeSeconds, (w, v) => w.i64(v))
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
