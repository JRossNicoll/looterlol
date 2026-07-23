import { and, eq, isNull } from "drizzle-orm";
import { apiError, json, parseBody, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { inboxRegistrationRequestSchema } from "@/lib/inbox/api-schemas";
import { INBOX_ROTATE_DOMAIN } from "@/lib/inbox/registration";
import { consumeInboxNonce, verifyInboxAuthorization } from "@/lib/inbox/server-auth";

export const POST = withApiGuard("inbox-rotate", 5, async (req) => {
  const parsed = await parseBody(req, inboxRegistrationRequestSchema, 4_096);
  if (!parsed.ok) return parsed.response;
  const db = getDb();
  if (!db) return apiError(503, "Inbox database unavailable");
  try {
    const auth = await verifyInboxAuthorization(parsed.data, INBOX_ROTATE_DOMAIN);
    const current = await db.query.ghostInboxes.findFirst({
      where: and(
        eq(schema.ghostInboxes.network, auth.body.network),
        eq(schema.ghostInboxes.normalizedHandle, auth.normalizedHandle),
        isNull(schema.ghostInboxes.revokedAt),
      ),
    });
    if (!current || current.ownerWallet !== auth.body.ownerWallet) {
      return apiError(403, "wallet does not own this Inbox");
    }
    if (auth.body.keyVersion !== current.keyVersion + 1) {
      return apiError(409, "key version must increase by exactly one");
    }
    await db.transaction(async (tx) => {
      await consumeInboxNonce(auth);
      const rows = await tx
        .update(schema.ghostInboxes)
        .set({
          publicEncryptionKey: auth.body.publicEncryptionKey,
          keyVersion: auth.body.keyVersion,
          registrationSignature: auth.body.signature,
          registrationMessageHash: auth.messageHash,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.ghostInboxes.id, current.id),
            eq(schema.ghostInboxes.keyVersion, current.keyVersion),
            isNull(schema.ghostInboxes.revokedAt),
          ),
        )
        .returning({ id: schema.ghostInboxes.id });
      if (rows.length !== 1) throw new Error("concurrent key rotation detected");
    });
    return json({ rotated: true, handle: auth.normalizedHandle, keyVersion: auth.body.keyVersion });
  } catch (error) {
    const message = error instanceof Error ? error.message : "rotation rejected";
    return apiError(422, message);
  }
});
