import { eq } from "drizzle-orm";
import { NATIVE_SOL_SENTINEL, solanaAddress } from "@ghost-links/shared";
import { apiError, json, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { fetchClaimFromChain } from "@/lib/solana";
import { findToken } from "@/lib/tokens";

/**
 * Public claim status. Chain-first: a live on-chain account means the claim
 * is unsettled. Settled claims are CLOSED on-chain (safer settlement — rent
 * returns to the creator), so the settlement kind (claimed vs refunded)
 * comes from the indexer database. Without a database, settled claims report
 * status "unknown" — never a fabricated state.
 */
export const GET = withApiGuard("claims-status", 60, async (_req, ctx) => {
  const { publicId } = await ctx.params;
  if (!publicId || !solanaAddress.safeParse(publicId).success) {
    return apiError(400, "invalid claim id");
  }

  const db = getDb();
  const row = db
    ? await db.query.claims.findFirst({ where: eq(schema.claims.publicId, publicId) })
    : null;

  const chain = await fetchClaimFromChain(publicId);
  if (chain) {
    const mint = chain.account.assetMint.toBase58();
    const token = findToken(mint);
    return json({
      publicId,
      network: env().NEXT_PUBLIC_SOLANA_NETWORK,
      status: "created" as const,
      assetMint: mint,
      isNativeSol: mint === NATIVE_SOL_SENTINEL,
      amountRaw: chain.account.amount.toString(),
      tokenDecimals: token?.decimals ?? (mint === NATIVE_SOL_SENTINEL ? 9 : 0),
      tokenSymbol: token?.symbol ?? "UNKNOWN",
      createdAt: Number(chain.account.createdAt),
      expiresAt: Number(chain.account.expiresAt),
      creator: chain.account.creator.toBase58(),
      claimSignature: null,
      refundSignature: null,
    });
  }

  if (row) {
    const token = findToken(row.assetMint);
    return json({
      publicId,
      network: row.network,
      status: row.status,
      assetMint: row.assetMint,
      isNativeSol: row.assetMint === NATIVE_SOL_SENTINEL,
      amountRaw: row.amountRaw.toString(),
      tokenDecimals: row.tokenDecimals,
      tokenSymbol: token?.symbol ?? (row.assetMint === NATIVE_SOL_SENTINEL ? "SOL" : "UNKNOWN"),
      createdAt: Number(row.createdAtChain),
      expiresAt: Number(row.expiresAtChain),
      creator: row.creatorAddress,
      claimSignature: row.claimSignature,
      refundSignature: row.refundSignature,
    });
  }

  return apiError(404, "claim not found");
});
