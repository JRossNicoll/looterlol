import { PublicKey } from "@solana/web3.js";
import {
  EXPIRATION_OPTIONS,
  NATIVE_SOL_SENTINEL,
  prepareClaimRequest,
  protocolFee,
} from "@ghost-links/shared";
import { deriveClaimPda } from "@ghost-links/sdk";
import { apiError, json, parseBody, withApiGuard } from "@/lib/api";
import { env } from "@/lib/env";
import { getConnection, programId } from "@/lib/solana";
import { findToken } from "@/lib/tokens";

/**
 * Provides transaction-building metadata: fee quote, recent blockhash,
 * expected PDA, constraints. Receives the bearer PUBLIC key only — the
 * schema is strict and rejects any payload carrying extra fields such as a
 * private seed.
 */
export const POST = withApiGuard("claims-prepare", 30, async (req) => {
  const body = await parseBody(req, prepareClaimRequest);
  if (!body.ok) return body.response;
  const { asset, amountRaw, expiration, bearerPubkey } = body.data;
  const e = env();

  const mint = asset === "SOL" ? NATIVE_SOL_SENTINEL : asset;
  const token = findToken(mint);
  if (!token) return apiError(400, "unsupported asset");

  const amount = BigInt(amountRaw);
  if (amount <= 0n) return apiError(400, "amount must be positive");
  if (asset === "SOL") {
    if (amount < e.GHOST_LINK_MIN_SOL_LAMPORTS) return apiError(400, "amount below minimum");
    if (amount > e.GHOST_LINK_MAX_SOL_LAMPORTS) return apiError(400, "amount above maximum");
  }

  const option = EXPIRATION_OPTIONS.find((o) => o.id === expiration);
  if (!option) return apiError(400, "invalid expiration option");
  if (option.seconds > e.GHOST_LINK_MAX_CLAIM_LIFETIME_SECONDS) {
    return apiError(400, "expiration exceeds the protocol maximum");
  }
  const expiresAt = Math.floor(Date.now() / 1000) + option.seconds;

  const fee = protocolFee(amount, e.GHOST_LINK_PROTOCOL_FEE_BPS);
  let bearer: PublicKey;
  try {
    bearer = new PublicKey(bearerPubkey);
  } catch {
    return apiError(400, "invalid bearer public key");
  }
  const [pda] = deriveClaimPda(bearer, programId());
  const { blockhash, lastValidBlockHeight } =
    await getConnection().getLatestBlockhash("confirmed");

  return json({
    network: e.NEXT_PUBLIC_SOLANA_NETWORK,
    programId: programId().toBase58(),
    expectedPda: pda.toBase58(),
    protocolFeeBps: e.GHOST_LINK_PROTOCOL_FEE_BPS,
    protocolFee: fee.toString(),
    totalDebit: (amount + fee).toString(),
    feeRecipient: e.GHOST_LINK_FEE_RECIPIENT || null,
    expiresAt,
    maxClaimLifetimeSeconds: e.GHOST_LINK_MAX_CLAIM_LIFETIME_SECONDS,
    blockhash,
    lastValidBlockHeight,
    token,
  });
});
