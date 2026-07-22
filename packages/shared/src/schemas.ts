import { z } from "zod";
import { EXPIRATION_OPTIONS } from "./constants.js";

/** base58 Solana address (loose length check; exact validation is on-curve). */
export const solanaAddress = z
  .string()
  .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, "invalid Solana address");

export const network = z.enum(["localnet", "devnet", "mainnet-beta"]);

export const expirationOptionId = z.enum(
  EXPIRATION_OPTIONS.map((o) => o.id) as [string, ...string[]],
);

/** u64 as decimal string (JSON cannot carry bigint). */
export const u64String = z.string().regex(/^\d{1,20}$/).refine((s) => {
  try {
    return BigInt(s) <= 0xffffffffffffffffn;
  } catch {
    return false;
  }
}, "value exceeds u64");

// ── API payloads ──────────────────────────────────────────────────────────────
// NOTE: no schema anywhere accepts a bearer private seed. Only the PUBLIC
// bearer key transits the API. Schemas are strict: unknown fields (e.g. a
// smuggled secret) are rejected. See docs/SECURITY_MODEL.md.

export const prepareClaimRequest = z.strictObject({
  network,
  asset: z.union([z.literal("SOL"), solanaAddress]),
  amountRaw: u64String,
  expiration: expirationOptionId,
  creator: solanaAddress,
  bearerPubkey: solanaAddress,
});

export const registerClaimRequest = z.strictObject({
  network,
  publicId: solanaAddress, // claim PDA address
  bearerPubkey: solanaAddress,
  creator: solanaAddress,
  assetMint: solanaAddress,
  amountRaw: u64String,
  expiresAt: z.number().int().positive(),
  creationSignature: z.string().min(64).max(120),
});

export const confirmTransactionRequest = z.strictObject({
  network,
  signature: z.string().min(64).max(120),
  publicId: solanaAddress,
  kind: z.enum(["create", "claim", "refund"]),
});

export const claimStatusResponse = z.object({
  publicId: solanaAddress,
  network,
  status: z.enum(["created", "claimed", "refunded", "unknown"]),
  assetMint: solanaAddress,
  amountRaw: u64String,
  tokenDecimals: z.number().int().min(0).max(18),
  tokenSymbol: z.string().max(16),
  createdAt: z.number().int(),
  expiresAt: z.number().int(),
  creator: solanaAddress,
  claimSignature: z.string().nullable(),
  refundSignature: z.string().nullable(),
});

export const tokenInfo = z.object({
  network,
  mint: solanaAddress,
  symbol: z.string().max(16),
  name: z.string().max(64),
  decimals: z.number().int().min(0).max(18),
  logoUri: z.string().url().nullable(),
  enabled: z.boolean(),
  tokenProgram: solanaAddress,
});

export const publicConfigResponse = z.object({
  network,
  programId: solanaAddress,
  protocolFeeBps: z.number().int().min(0).max(500),
  feeRecipient: solanaAddress.nullable(),
  minSolLamports: u64String,
  maxSolLamports: u64String,
  maxClaimLifetimeSeconds: z.number().int().positive(),
  sponsoredClaimsEnabled: z.boolean(),
  explorerUrl: z.string().url(),
});

export type PrepareClaimRequest = z.infer<typeof prepareClaimRequest>;
export type RegisterClaimRequest = z.infer<typeof registerClaimRequest>;
export type ClaimStatusResponse = z.infer<typeof claimStatusResponse>;
export type TokenInfo = z.infer<typeof tokenInfo>;
export type PublicConfigResponse = z.infer<typeof publicConfigResponse>;
