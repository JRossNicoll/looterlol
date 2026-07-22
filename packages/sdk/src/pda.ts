import { PublicKey } from "@solana/web3.js";
import { CLAIM_SEED, CONFIG_SEED } from "@ghost-links/shared";

const CLAIM_SEED_BYTES = new TextEncoder().encode(CLAIM_SEED);
const CONFIG_SEED_BYTES = new TextEncoder().encode(CONFIG_SEED);

/** claim PDA = find(["ghost-link", bearerPubkey], programId) */
export function deriveClaimPda(
  bearerPubkey: PublicKey,
  programId: PublicKey,
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [CLAIM_SEED_BYTES, bearerPubkey.toBytes()],
    programId,
  );
}

export function deriveConfigPda(programId: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([CONFIG_SEED_BYTES], programId);
}
