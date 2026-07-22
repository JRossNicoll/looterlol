import { PublicKey } from "@solana/web3.js";
import { ClaimStatus } from "@ghost-links/shared";
import { ByteReader } from "./codec.js";
import { ACCOUNT } from "./discriminators.js";

export interface GhostClaimAccount {
  version: number;
  creator: PublicKey;
  assetMint: PublicKey;
  commitment: Uint8Array;
  amount: bigint;
  protocolFee: bigint;
  createdAt: bigint;
  expiresAt: bigint;
  claimedAt: bigint;
  refundedAt: bigint;
  status: ClaimStatus;
  bump: number;
}

export interface ProtocolConfigAccount {
  admin: PublicKey;
  feeRecipient: PublicKey;
  protocolFeeBps: number;
  minSolLamports: bigint;
  maxSolLamports: bigint;
  paused: boolean;
  supportedMints: PublicKey[];
  bump: number;
}

function checkDiscriminator(data: Uint8Array, expected: Uint8Array, name: string): ByteReader {
  const r = new ByteReader(data);
  const disc = r.fixedBytes(8);
  if (!disc.every((b, i) => b === expected[i])) {
    throw new Error(`account is not a ${name} (discriminator mismatch)`);
  }
  return r;
}

export function decodeGhostClaim(data: Uint8Array): GhostClaimAccount {
  const r = checkDiscriminator(data, ACCOUNT.ghostClaim, "GhostClaim");
  const version = r.u8();
  const creator = new PublicKey(r.fixedBytes(32));
  const assetMint = new PublicKey(r.fixedBytes(32));
  const commitment = r.fixedBytes(32);
  const amount = r.u64();
  const protocolFee = r.u64();
  const createdAt = r.i64();
  const expiresAt = r.i64();
  const claimedAt = r.i64();
  const refundedAt = r.i64();
  const statusByte = r.u8();
  if (statusByte > ClaimStatus.Cancelled) throw new Error("unknown claim status");
  const bump = r.u8();
  return {
    version,
    creator,
    assetMint,
    commitment,
    amount,
    protocolFee,
    createdAt,
    expiresAt,
    claimedAt,
    refundedAt,
    status: statusByte as ClaimStatus,
    bump,
  };
}

export function decodeProtocolConfig(data: Uint8Array): ProtocolConfigAccount {
  const r = checkDiscriminator(data, ACCOUNT.protocolConfig, "ProtocolConfig");
  const admin = new PublicKey(r.fixedBytes(32));
  const feeRecipient = new PublicKey(r.fixedBytes(32));
  const protocolFeeBps = r.u16();
  const minSolLamports = r.u64();
  const maxSolLamports = r.u64();
  const paused = r.bool();
  const count = r.u32();
  if (count > 16) throw new Error("supported mint list too long");
  const supportedMints: PublicKey[] = [];
  for (let i = 0; i < count; i++) supportedMints.push(new PublicKey(r.fixedBytes(32)));
  const bump = r.u8();
  return {
    admin,
    feeRecipient,
    protocolFeeBps,
    minSolLamports,
    maxSolLamports,
    paused,
    supportedMints,
    bump,
  };
}
