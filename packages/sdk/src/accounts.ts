import { PublicKey } from "@solana/web3.js";
import { ByteReader } from "./codec.js";
import { ACCOUNT } from "./discriminators.js";

export interface GhostClaimAccount {
  version: number;
  creator: PublicKey;
  assetMint: PublicKey;
  bearerPubkey: PublicKey;
  nonce: bigint;
  amount: bigint;
  protocolFee: bigint;
  createdAt: bigint;
  expiresAt: bigint;
  bump: number;
}

export interface ProtocolConfigAccount {
  admin: PublicKey;
  feeRecipient: PublicKey;
  protocolFeeBps: number;
  minSolLamports: bigint;
  maxSolLamports: bigint;
  maxClaimLifetimeSeconds: bigint;
  genesisHash: Uint8Array;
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
  return {
    version: r.u8(),
    creator: new PublicKey(r.fixedBytes(32)),
    assetMint: new PublicKey(r.fixedBytes(32)),
    bearerPubkey: new PublicKey(r.fixedBytes(32)),
    nonce: r.u64(),
    amount: r.u64(),
    protocolFee: r.u64(),
    createdAt: r.i64(),
    expiresAt: r.i64(),
    bump: r.u8(),
  };
}

export function decodeProtocolConfig(data: Uint8Array): ProtocolConfigAccount {
  const r = checkDiscriminator(data, ACCOUNT.protocolConfig, "ProtocolConfig");
  const admin = new PublicKey(r.fixedBytes(32));
  const feeRecipient = new PublicKey(r.fixedBytes(32));
  const protocolFeeBps = r.u16();
  const minSolLamports = r.u64();
  const maxSolLamports = r.u64();
  const maxClaimLifetimeSeconds = r.i64();
  const genesisHash = r.fixedBytes(32);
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
    maxClaimLifetimeSeconds,
    genesisHash,
    paused,
    supportedMints,
    bump,
  };
}
