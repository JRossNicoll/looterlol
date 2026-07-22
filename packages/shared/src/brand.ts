/**
 * Branded primitive types. These prevent the classic Solana unit bugs:
 * mixing lamports with UI SOL, raw token amounts with decimal-adjusted
 * amounts, or millisecond timestamps with on-chain unix seconds.
 */
declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };

/** Native SOL amount in lamports (1 SOL = 1_000_000_000 lamports). */
export type Lamports = Brand<bigint, "Lamports">;
/** SPL token amount in the mint's smallest unit (no decimal adjustment). */
export type RawTokenAmount = Brand<bigint, "RawTokenAmount">;
/** Human-facing decimal-adjusted amount, kept as a string to avoid float loss. */
export type UiAmount = Brand<string, "UiAmount">;
/** Unix timestamp in seconds (matches on-chain i64 clocks). */
export type UnixSeconds = Brand<number, "UnixSeconds">;
/** 32-byte SHA-256 commitment over the domain-separated secret. */
export type Commitment = Brand<Uint8Array, "Commitment">;
/** 32-byte raw claim secret. Never leaves the browser unencrypted. */
export type ClaimSecret = Brand<Uint8Array, "ClaimSecret">;
/** base64url-encoded claim secret carried in the URL fragment. */
export type EncodedSecret = Brand<string, "EncodedSecret">;
/** Public claim identifier — the base58 claim PDA address. */
export type PublicClaimId = Brand<string, "PublicClaimId">;

export const lamports = (v: bigint): Lamports => {
  if (v < 0n) throw new RangeError("lamports must be non-negative");
  return v as Lamports;
};
export const rawTokenAmount = (v: bigint): RawTokenAmount => {
  if (v < 0n) throw new RangeError("raw token amount must be non-negative");
  return v as RawTokenAmount;
};
export const unixSeconds = (v: number): UnixSeconds => {
  if (!Number.isInteger(v) || v < 0) throw new RangeError("unix seconds must be a non-negative integer");
  return v as UnixSeconds;
};
export const nowUnix = (): UnixSeconds => unixSeconds(Math.floor(Date.now() / 1000));
