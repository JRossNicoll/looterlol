/**
 * Protocol constants. These values are consensus-critical: the Rust program,
 * the SDK and the browser must agree byte-for-byte. Changing any of them is a
 * protocol version bump. Cross-checked by test-vectors/bearer-claims.json.
 */

/** Domain-separation prefix for the claim authorization message (ASCII). */
export const CLAIM_AUTH_DOMAIN = "ghost-links-claim-v1";
export const CLAIM_AUTH_DOMAIN_BYTES: Uint8Array = new TextEncoder().encode(CLAIM_AUTH_DOMAIN);

/** Claim PDA seed prefix. PDA = find(["ghost-link", bearerPubkey], programId). */
export const CLAIM_SEED = "ghost-link";
export const CONFIG_SEED = "config";

/** Exact byte length of the bearer private seed carried in the URL fragment. */
export const SECRET_LENGTH = 32;

/**
 * Canonical claim message length:
 * domain(20) + genesis(32) + program(32) + claim(32) + recipient(32)
 * + nonce u64 LE(8) + expiresAt i64 LE(8).
 */
export const CLAIM_MESSAGE_LENGTH = 20 + 32 + 32 + 32 + 32 + 8 + 8;

/** Sentinel `asset_mint` value representing native SOL: the System Program id. */
export const NATIVE_SOL_SENTINEL = "11111111111111111111111111111111";

/**
 * Supported expiration offsets, in seconds. Every claim MUST expire — there
 * is deliberately no "never" option; the program enforces a configurable
 * maximum lifetime (default 30 days) so unclaimed funds always become
 * refundable.
 */
export const EXPIRATION_OPTIONS = [
  { id: "1h", label: "1 hour", seconds: 3_600 },
  { id: "24h", label: "24 hours", seconds: 86_400 },
  { id: "7d", label: "7 days", seconds: 604_800 },
  { id: "30d", label: "30 days", seconds: 2_592_000 },
] as const;
export type ExpirationOptionId = (typeof EXPIRATION_OPTIONS)[number]["id"];

/** Default protocol maximum claim lifetime (30 days), set at initialization. */
export const DEFAULT_MAX_CLAIM_LIFETIME_SECONDS = 2_592_000;

export const BPS_DENOMINATOR = 10_000n;
/** Hard on-chain cap for the protocol fee (5%): guards admin fat-fingers. */
export const MAX_PROTOCOL_FEE_BPS = 500;

export const LAMPORTS_PER_SOL = 1_000_000_000n;

/** Networks the app understands. */
export type Network = "localnet" | "devnet" | "mainnet-beta";

/**
 * Claim lifecycle status as tracked OFF-chain. On-chain, a live account
 * means "created"; settled claims are closed and the settlement kind is
 * recorded by the indexer from program events.
 */
export type ClaimStatusText = "created" | "claimed" | "refunded" | "unknown";
