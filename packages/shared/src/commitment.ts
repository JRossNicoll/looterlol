import type { ClaimSecret } from "./brand.js";
import { SECRET_LENGTH } from "./constants.js";

/**
 * Generate a fresh 32-byte bearer private seed using the platform CSPRNG.
 * The Ed25519 bearer keypair is derived from this seed (packages/sdk).
 * Must only ever run in the environment that owns the secret (the browser
 * for real links; Node only for tests and vector generation).
 */
export function generateSecret(): ClaimSecret {
  const secret = new Uint8Array(SECRET_LENGTH);
  globalThis.crypto.getRandomValues(secret);
  return secret as ClaimSecret;
}

/** Generate a random non-zero u64 claim nonce. */
export function generateNonce(): bigint {
  const bytes = new Uint8Array(8);
  do {
    globalThis.crypto.getRandomValues(bytes);
  } while (bytes.every((b) => b === 0));
  let n = 0n;
  for (let i = 7; i >= 0; i--) n = (n << 8n) | BigInt(bytes[i] ?? 0);
  return n;
}

/** Constant-time byte comparison (defensive; used in browser-side checks). */
export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
