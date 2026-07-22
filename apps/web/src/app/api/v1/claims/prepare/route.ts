import { PublicKey } from "@solana/web3.js";
import {
  EXPIRATION_OPTIONS,
  NATIVE_SOL_SENTINEL,
  fromHex,
  prepareClaimRequest,
  protocolFee,
  type Commitment,
} from "@ghost-links/shared";
import { deriveClaimPda } from "@ghost-links/sdk";
import { apiError, json, parseBody, withApiGuard } from "@/lib/api";
import { env } from "@/lib/env";
import { getConnection, programId } from "@/lib/solana";
import { findToken } from "@/lib/tokens";

/**
 * Provides transaction-building metadata: fee quote, recent blockhash,
 * expected PDA, constraints. Receives the COMMITMENT only — the schema is
 * strict and rejects any payload carrying extra fields such as a secret.
 */
export const POST = withApiGuard("claims-prepare", 30, async (req) => {
  const body = await parseBody(req, prepareClaimRequest);
  if (!body.ok) return body.response;
  const { asset, amountRaw, expiration, commitment } = body.data;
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
  const expiresAt =
    option.seconds === null ? 0 : Math.floor(Date.now() / 1000) + option.seconds;

  const fee = protocolFee(amount, e.GHOST_LINK_PROTOCOL_FEE_BPS);
  const [pda] = deriveClaimPda(fromHex(commitment) as Commitment, programId());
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
    blockhash,
    lastValidBlockHeight,
    token,
  });
});

// Explicitly document that this endpoint never accepts secrets: any attempt
// to POST one is rejected by the strict schema above (see shared/schemas.ts).
export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: { Allow: "POST, OPTIONS" } });
}
