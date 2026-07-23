import { and, eq, isNull } from "drizzle-orm";
import { apiError, json, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { normalizeInboxHandle } from "@/lib/inbox/handles";
import { env } from "@/lib/env";

export const GET = withApiGuard("inbox-resolve", 120, async (_req, ctx) => {
  const { handle: raw } = await ctx.params;
  let handle: string;
  try {
    handle = normalizeInboxHandle(raw ?? "");
  } catch {
    return apiError(400, "invalid Inbox handle");
  }
  const db = getDb();
  if (!db) return apiError(503, "Inbox database unavailable");
  const row = await db.query.ghostInboxes.findFirst({
    where: and(
      eq(schema.ghostInboxes.network, env().NEXT_PUBLIC_SOLANA_NETWORK),
      eq(schema.ghostInboxes.normalizedHandle, handle),
      isNull(schema.ghostInboxes.revokedAt),
    ),
    columns: {
      normalizedHandle: true,
      ownerWallet: true,
      network: true,
      publicEncryptionKey: true,
      keyVersion: true,
    },
  });
  if (!row) return apiError(404, "Looter Inbox not found");
  return json({
    handle: row.normalizedHandle,
    ownerWallet: row.ownerWallet,
    network: row.network,
    publicEncryptionKey: row.publicEncryptionKey,
    keyVersion: row.keyVersion,
  });
});
