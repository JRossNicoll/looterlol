import type { PublicKey } from "@solana/web3.js";
import {
  CLAIM_AUTH_DOMAIN_BYTES,
  CLAIM_MESSAGE_LENGTH,
} from "@ghost-links/shared";
import type { ClaimMessage } from "@ghost-links/shared";

export interface ClaimMessageFields {
  /** Genesis hash of the target cluster (32 bytes) — pinned in the on-chain
   * config; prevents cross-network signature replay. */
  genesisHash: Uint8Array;
  programId: PublicKey;
  claimPda: PublicKey;
  recipient: PublicKey;
  nonce: bigint;
  expiresAt: bigint;
}

/**
 * Canonical claim authorization message. MUST be byte-identical to
 * `build_claim_message` in programs/ghost_links/src/state.rs — pinned by
 * packages/shared/test-vectors/bearer-claims.json.
 *
 * layout: domain(20) | genesis(32) | program(32) | claim(32) | recipient(32)
 *         | nonce u64 LE(8) | expiresAt i64 LE(8)
 */
export function buildClaimMessage(fields: ClaimMessageFields): ClaimMessage {
  if (fields.genesisHash.length !== 32) throw new Error("genesis hash must be 32 bytes");
  const out = new Uint8Array(CLAIM_MESSAGE_LENGTH);
  let off = 0;
  const put = (bytes: Uint8Array) => {
    out.set(bytes, off);
    off += bytes.length;
  };
  put(CLAIM_AUTH_DOMAIN_BYTES);
  put(fields.genesisHash);
  put(fields.programId.toBytes());
  put(fields.claimPda.toBytes());
  put(fields.recipient.toBytes());
  const nums = new Uint8Array(16);
  const view = new DataView(nums.buffer);
  view.setBigUint64(0, fields.nonce, true);
  view.setBigInt64(8, fields.expiresAt, true);
  put(nums);
  if (off !== CLAIM_MESSAGE_LENGTH) throw new Error("message length invariant violated");
  return out as ClaimMessage;
}
