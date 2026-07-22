import { PublicKey } from "@solana/web3.js";
import { CLAIM_SEED, CONFIG_SEED, type Commitment } from "@ghost-links/shared";

const CLAIM_SEED_BYTES = new TextEncoder().encode(CLAIM_SEED);
const CONFIG_SEED_BYTES = new TextEncoder().encode(CONFIG_SEED);

/** claim PDA = find(["ghost-link", commitment], programId) */
export function deriveClaimPda(
  commitment: Commitment,
  programId: PublicKey,
): [PublicKey, number] {
  if (commitment.length !== 32) throw new Error("commitment must be 32 bytes");
  return PublicKey.findProgramAddressSync(
    [CLAIM_SEED_BYTES, commitment],
    programId,
  );
}

export function deriveConfigPda(programId: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([CONFIG_SEED_BYTES], programId);
}
