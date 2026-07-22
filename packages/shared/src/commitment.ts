import type { ClaimSecret, Commitment } from "./brand.js";
import {
  COMMITMENT_DOMAIN_BYTES,
  COMMITMENT_LENGTH,
  SECRET_LENGTH,
} from "./constants.js";

/**
 * Generate a fresh 32-byte claim secret using the platform CSPRNG.
 * Must only ever run in the environment that owns the secret (the browser
 * for real links; Node only for tests and vector generation).
 */
export function generateSecret(): ClaimSecret {
  const secret = new Uint8Array(SECRET_LENGTH);
  globalThis.crypto.getRandomValues(secret);
  return secret as ClaimSecret;
}

/**
 * commitment = SHA-256( "ghost-links-v1" || secret )
 *
 * Domain separation prevents cross-protocol preimage reuse. The Rust program
 * computes the identical hash on-chain (programs/ghost_links/src/lib.rs) and
 * both sides are pinned by packages/shared/test-vectors/commitments.json.
 */
export async function createCommitment(secret: ClaimSecret): Promise<Commitment> {
  if (secret.length !== SECRET_LENGTH) {
    throw new Error(`secret must be exactly ${SECRET_LENGTH} bytes`);
  }
  const preimage = new Uint8Array(COMMITMENT_DOMAIN_BYTES.length + secret.length);
  preimage.set(COMMITMENT_DOMAIN_BYTES, 0);
  preimage.set(secret, COMMITMENT_DOMAIN_BYTES.length);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", preimage);
  const out = new Uint8Array(digest);
  if (out.length !== COMMITMENT_LENGTH) throw new Error("unexpected digest length");
  return out as Commitment;
}

/** Constant-time byte comparison (defensive; used in browser-side checks). */
export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
