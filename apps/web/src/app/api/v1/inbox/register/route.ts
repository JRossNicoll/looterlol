import { apiError, json, parseBody, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { inboxRegistrationRequestSchema } from "@/lib/inbox/api-schemas";
import { consumeInboxNonce, verifyInboxAuthorization } from "@/lib/inbox/server-auth";

export const POST = withApiGuard("inbox-register", 10, async (req) => {
  const parsed = await parseBody(req, inboxRegistrationRequestSchema, 4_096);
  if (!parsed.ok) return parsed.response;
  if (parsed.data.keyVersion !== 1) return apiError(400, "initial key version must be 1");
  const db = getDb();
  if (!db) return apiError(503, "Inbox database unavailable");

  try {
    const auth = await verifyInboxAuthorization(parsed.data);
    await db.transaction(async (tx) => {
      await consumeInboxNonce(auth);
      await tx.insert(schema.ghostInboxes).values({
        id: crypto.randomUUID(),
        normalizedHandle: auth.normalizedHandle,
        displayHandle: auth.normalizedHandle,
        ownerWallet: auth.body.ownerWallet,
        network: auth.body.network,
        publicEncryptionKey: auth.body.publicEncryptionKey,
        keyVersion: auth.body.keyVersion,
        registrationSignature: auth.body.signature,
        registrationMessageHash: auth.messageHash,
      });
    });
    return json({ registered: true, handle: auth.normalizedHandle, keyVersion: 1 }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "registration rejected";
    if (/duplicate|unique/i.test(message)) return apiError(409, "handle or key already registered");
    return apiError(422, message);
  }
});
