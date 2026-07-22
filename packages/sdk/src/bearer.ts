import { Keypair, PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";
import { SECRET_LENGTH } from "@ghost-links/shared";
import type { ClaimMessage, ClaimSecret } from "@ghost-links/shared";

/**
 * The bearer keypair: an Ed25519 keypair whose 32-byte private seed is the
 * claim link secret (URL fragment). Only the PUBLIC key ever leaves the
 * bearer's environment — creation stores it on-chain, and claiming publishes
 * a signature, never the seed. This is what makes claims front-running-proof:
 * observing a claim transaction reveals nothing that authorizes a different
 * recipient.
 */
export function deriveBearerKeypair(seed: ClaimSecret): Keypair {
  if (seed.length !== SECRET_LENGTH) {
    throw new Error(`bearer seed must be exactly ${SECRET_LENGTH} bytes`);
  }
  return Keypair.fromSeed(seed);
}

export function deriveBearerPubkey(seed: ClaimSecret): PublicKey {
  return deriveBearerKeypair(seed).publicKey;
}

/** Detached Ed25519 signature over the canonical claim message. */
export function signClaimMessage(seed: ClaimSecret, message: ClaimMessage): Uint8Array {
  const keypair = deriveBearerKeypair(seed);
  return nacl.sign.detached(message, keypair.secretKey);
}
