import { eq } from "drizzle-orm";
import { confirmTransactionRequest } from "@ghost-links/shared";
import { apiError, json, parseBody, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { getConnection, fetchClaimFromChain } from "@/lib/solana";
import { parseEventLogs } from "@/indexer/events";

/**
 * Records a claim/refund signature after the client observed confirmation.
 * Settled claims are closed on-chain, so verification reads the TRANSACTION:
 * it must exist, have succeeded, touch this claim, and emit the matching
 * program event. Client assertions are never trusted directly.
 */
export const POST = withApiGuard("tx-confirm", 30, async (req) => {
  const body = await parseBody(req, confirmTransactionRequest);
  if (!body.ok) return body.response;
  const { signature, publicId, kind } = body.data;

  if (kind === "create") {
    const chain = await fetchClaimFromChain(publicId);
    return json({ recorded: false, status: chain ? "created" : "unknown" }, chain ? 200 : 404);
  }

  const tx = await getConnection().getTransaction(signature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });
  if (!tx?.meta || tx.meta.err) return apiError(422, "transaction not found or failed");
  const events = parseEventLogs(tx.meta.logMessages ?? []);
  const expectedKind = kind === "claim" ? "claimed" : "refunded";
  const event = events.find((e) => e.kind === expectedKind && e.claim === publicId);
  if (!event) return apiError(422, "transaction does not settle this claim");

  const db = getDb();
  if (!db) return json({ recorded: false, status: expectedKind }, 202);

  const patch =
    kind === "claim"
      ? { status: "claimed" as const, claimSignature: signature }
      : { status: "refunded" as const, refundSignature: signature };
  await db
    .update(schema.claims)
    .set({ ...patch, lastVerifiedAt: new Date() })
    .where(eq(schema.claims.publicId, publicId));
  return json({ recorded: true, status: expectedKind });
});
