import { eq } from "drizzle-orm";
import { confirmTransactionRequest } from "@ghost-links/shared";
import { apiError, json, parseBody, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { fetchClaimFromChain } from "@/lib/solana";

/**
 * Records a claim/refund signature after the client observed confirmation.
 * The database status is set from the CHAIN account state, not from the
 * client's word — the signature is only stored if the account state agrees.
 */
export const POST = withApiGuard("tx-confirm", 30, async (req) => {
  const body = await parseBody(req, confirmTransactionRequest);
  if (!body.ok) return body.response;
  const { signature, publicId, kind } = body.data;

  const chain = await fetchClaimFromChain(publicId);
  if (!chain) return apiError(404, "claim not found on chain");

  const db = getDb();
  if (!db) return json({ recorded: false, status: chain.statusText }, 202);

  const expectedStatus = kind === "claim" ? "claimed" : kind === "refund" ? "refunded" : "created";
  if (chain.statusText !== expectedStatus) {
    // Chain has not (yet) reached the state the client asserts. Do not record.
    return json({ recorded: false, status: chain.statusText }, 409);
  }

  const patch =
    kind === "claim"
      ? { status: "claimed" as const, claimSignature: signature }
      : kind === "refund"
        ? { status: "refunded" as const, refundSignature: signature }
        : {};
  if (Object.keys(patch).length > 0) {
    await db
      .update(schema.claims)
      .set({ ...patch, lastVerifiedAt: new Date() })
      .where(eq(schema.claims.publicId, publicId));
  }
  return json({ recorded: true, status: chain.statusText });
});
