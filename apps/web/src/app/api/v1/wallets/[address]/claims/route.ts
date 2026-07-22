import { and, desc, eq } from "drizzle-orm";
import { solanaAddress } from "@ghost-links/shared";
import { apiError, json, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/env";

/** Claims created by a wallet (dashboard). Requires the database/indexer. */
export const GET = withApiGuard("wallet-claims", 60, async (_req, ctx) => {
  const { address } = await ctx.params;
  if (!address || !solanaAddress.safeParse(address).success) {
    return apiError(400, "invalid wallet address");
  }
  const db = getDb();
  if (!db) return json({ claims: [], degraded: true });

  const rows = await db.query.claims.findMany({
    where: and(
      eq(schema.claims.creatorAddress, address),
      eq(schema.claims.network, env().NEXT_PUBLIC_SOLANA_NETWORK),
    ),
    orderBy: [desc(schema.claims.createdAtChain)],
    limit: 200,
  });

  return json({
    degraded: false,
    claims: rows.map((r) => ({
      publicId: r.publicId,
      assetMint: r.assetMint,
      amountRaw: r.amountRaw.toString(),
      tokenDecimals: r.tokenDecimals,
      createdAt: Number(r.createdAtChain),
      expiresAt: Number(r.expiresAtChain),
      status: r.status,
      creationSignature: r.creationSignature,
      claimSignature: r.claimSignature,
      refundSignature: r.refundSignature,
    })),
  });
});
