import { eq } from "drizzle-orm";
import { NATIVE_SOL_SENTINEL, solanaAddress } from "@ghost-links/shared";
import { apiError, json, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { fetchClaimFromChain } from "@/lib/solana";
import { findToken } from "@/lib/tokens";

/**
 * Public claim status. Chain-first: the on-chain account is authoritative;
 * the database only contributes transaction signatures for display. Answers
 * identically for existing and non-existing IDs shape-wise — no oracle beyond
 * what the chain itself exposes.
 */
export const GET = withApiGuard("claims-status", 60, async (_req, ctx) => {
  const { publicId } = await ctx.params;
  if (!publicId || !solanaAddress.safeParse(publicId).success) {
    return apiError(400, "invalid claim id");
  }

  const chain = await fetchClaimFromChain(publicId);
  if (!chain) return apiError(404, "claim not found");

  const mint = chain.account.assetMint.toBase58();
  const token = findToken(mint);
  const db = getDb();
  const row = db
    ? await db.query.claims.findFirst({ where: eq(schema.claims.publicId, publicId) })
    : null;

  return json({
    publicId,
    network: env().NEXT_PUBLIC_SOLANA_NETWORK,
    status: chain.statusText,
    assetMint: mint,
    isNativeSol: mint === NATIVE_SOL_SENTINEL,
    amountRaw: chain.account.amount.toString(),
    tokenDecimals: token?.decimals ?? (mint === NATIVE_SOL_SENTINEL ? 9 : 0),
    tokenSymbol: token?.symbol ?? "UNKNOWN",
    createdAt: Number(chain.account.createdAt),
    expiresAt: Number(chain.account.expiresAt),
    creator: chain.account.creator.toBase58(),
    claimSignature: row?.claimSignature ?? null,
    refundSignature: row?.refundSignature ?? null,
  });
});
