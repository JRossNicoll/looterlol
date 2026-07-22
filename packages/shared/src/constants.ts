/**
 * Protocol constants. These values are consensus-critical: the Rust program,
 * the SDK and the browser must agree byte-for-byte. Changing any of them is a
 * protocol version bump. Cross-checked by test-vectors/commitments.json.
 */

/** Domain-separation prefix for the claim commitment hash (ASCII bytes). */
export const COMMITMENT_DOMAIN = "ghost-links-v1";
export const COMMITMENT_DOMAIN_BYTES: Uint8Array = new TextEncoder().encode(COMMITMENT_DOMAIN);

/** Claim PDA seed prefix. PDA = find(["ghost-link", commitment], programId). */
export const CLAIM_SEED = "ghost-link";
export const CONFIG_SEED = "config";

/** Exact byte length of the raw claim secret. */
export const SECRET_LENGTH = 32;
/** Byte length of the SHA-256 commitment. */
export const COMMITMENT_LENGTH = 32;

/** Sentinel `asset_mint` value representing native SOL: the System Program id. */
export const NATIVE_SOL_SENTINEL = "11111111111111111111111111111111";

/** expires_at value meaning "never expires" (refund is then impossible). */
export const NO_EXPIRY = 0;

/** Supported expiration offsets, in seconds. `null` = no expiration. */
export const EXPIRATION_OPTIONS = [
  { id: "1h", label: "1 hour", seconds: 3_600 },
  { id: "24h", label: "24 hours", seconds: 86_400 },
  { id: "7d", label: "7 days", seconds: 604_800 },
  { id: "30d", label: "30 days", seconds: 2_592_000 },
  { id: "never", label: "No expiration", seconds: null },
] as const;
export type ExpirationOptionId = (typeof EXPIRATION_OPTIONS)[number]["id"];

/** On-chain claim status discriminants (must match the Rust enum order). */
export enum ClaimStatus {
  Created = 0,
  Claimed = 1,
  Refunded = 2,
  Cancelled = 3,
}

export const BPS_DENOMINATOR = 10_000n;
/** Hard on-chain cap for the protocol fee (5%): guards admin fat-fingers. */
export const MAX_PROTOCOL_FEE_BPS = 500;

export const LAMPORTS_PER_SOL = 1_000_000_000n;

/** Networks the app understands. */
export type Network = "localnet" | "devnet" | "mainnet-beta";
