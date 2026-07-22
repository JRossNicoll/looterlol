import { eq } from "drizzle-orm";
import { NATIVE_SOL_SENTINEL, registerClaimRequest } from "@ghost-links/shared";
import { apiError, json, parseBody, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { programId, verifyRegistration } from "@/lib/solana";
import { findToken } from "@/lib/tokens";

/**
 * Registers public operational metadata for a submitted claim. Every field is
 * re-verified against the on-chain account before anything is stored — the
 * client is treated as untrusted. No secret ever transits this endpoint
 * (strict schema; unknown fields rejected).
 */
export const POST = withApiGuard("claims-register", 20, async (req) => {
  const body = await parseBody(req, registerClaimRequest);
  if (!body.ok) return body.response;
  const payload = body.data;
  const e = env();

  if (payload.network !== e.NEXT_PUBLIC_SOLANA_NETWORK) {
    return apiError(400, "network mismatch");
  }

  const verified = await verifyRegistration(payload);
  if (!verified.ok) {
    logger.warn({ publicId: payload.publicId, reason: verified.reason }, "registration rejected");
    return apiError(422, `on-chain verification failed: ${verified.reason}`);
  }

  const db = getDb();
  if (!db) {
    // Pure-chain mode: registration is a no-op; the claim still works.
    return json({ registered: false, reason: "database disabled" }, 202);
  }

  const token = findToken(verified.claim.account.assetMint.toBase58() ?? NATIVE_SOL_SENTINEL);
  const account = verified.claim.account;
  const row = {
    publicId: payload.publicId,
    network: payload.network,
    programId: programId().toBase58(),
    pdaAddress: payload.publicId,
    commitment: payload.commitment,
    creatorAddress: account.creator.toBase58(),
    assetMint: account.assetMint.toBase58(),
    amountRaw: account.amount,
    tokenDecimals: token?.decimals ?? (account.assetMint.toBase58() === NATIVE_SOL_SENTINEL ? 9 : 0),
    createdAtChain: account.createdAt,
    expiresAtChain: account.expiresAt,
    status: "created" as const,
    creationSignature: payload.creationSignature,
    lastVerifiedAt: new Date(),
  };

  await db
    .insert(schema.claims)
    .values(row)
    .onConflictDoNothing({ target: [schema.claims.creationSignature] });

  const stored = await db.query.claims.findFirst({
    where: eq(schema.claims.publicId, payload.publicId),
    columns: { id: true },
  });
  return json({ registered: true, id: stored?.id ?? null }, 201);
});
