import { and, eq, isNull } from "drizzle-orm";
import { apiError, json, parseBody, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { inboxRegistrationRequestSchema } from "@/lib/inbox/api-schemas";
import { INBOX_REVOKE_DOMAIN } from "@/lib/inbox/registration";
import { consumeInboxNonce, verifyInboxAuthorization } from "@/lib/inbox/server-auth";

export const POST = withApiGuard("inbox-revoke", 5, async (req) => {
  const parsed = await parseBody(req, inboxRegistrationRequestSchema, 4_096);
  if (!parsed.ok) return parsed.response;
  const db = getDb();
  if (!db) return apiError(503, "Inbox database unavailable");
  try {
    const auth = await verifyInboxAuthorization(parsed.data, INBOX_REVOKE_DOMAIN);
    await db.transaction(async (tx) => {
      await consumeInboxNonce(auth);
      const rows = await tx
        .update(schema.ghostInboxes)
        .set({ revokedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(schema.ghostInboxes.network, auth.body.network),
            eq(schema.ghostInboxes.normalizedHandle, auth.normalizedHandle),
            eq(schema.ghostInboxes.ownerWallet, auth.body.ownerWallet),
            eq(schema.ghostInboxes.publicEncryptionKey, auth.body.publicEncryptionKey),
            eq(schema.ghostInboxes.keyVersion, auth.body.keyVersion),
            isNull(schema.ghostInboxes.revokedAt),
          ),
        )
        .returning({ id: schema.ghostInboxes.id });
      if (rows.length !== 1) throw new Error("active Inbox not found");
    });
    return json({ revoked: true, handle: auth.normalizedHandle });
  } catch (error) {
    const message = error instanceof Error ? error.message : "revocation rejected";
    return apiError(422, message);
  }
});
