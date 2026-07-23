import { and, desc, eq, lt, or } from "drizzle-orm";
import { fromBase64Url, toBase64Url } from "@ghost-links/shared";
import { apiError, json, parseBody, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { inboxAnnouncementRequestSchema } from "@/lib/inbox/api-schemas";
import { getConnection, fetchClaimFromChain, programId } from "@/lib/solana";
import { logsScopedToProgram, parseEventLogs } from "@/indexer/events";

interface FeedCursor {
  createdAt: string;
  id: string;
}

function encodeCursor(cursor: FeedCursor): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(cursor)));
}

function decodeCursor(value: string): FeedCursor | null {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(value))) as FeedCursor;
    if (!parsed.id || !Number.isFinite(new Date(parsed.createdAt).getTime())) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const POST = withApiGuard("inbox-announcement-post", 20, async (req) => {
  const e = env();
  const parsed = await parseBody(
    req,
    inboxAnnouncementRequestSchema,
    e.INBOX_ANNOUNCEMENT_MAX_CIPHERTEXT_BYTES + 4_096,
  );
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  if (body.network !== e.NEXT_PUBLIC_SOLANA_NETWORK) return apiError(400, "network mismatch");
  try {
    if (fromBase64Url(body.ephemeralPublicKey).length !== 32) {
      return apiError(400, "invalid ephemeral key");
    }
    if (fromBase64Url(body.viewTag).length !== 8) return apiError(400, "invalid view tag");
    if (fromBase64Url(body.nonce).length !== 24) return apiError(400, "invalid nonce");
    if (fromBase64Url(body.ciphertext).length > e.INBOX_ANNOUNCEMENT_MAX_CIPHERTEXT_BYTES) {
      return apiError(413, "ciphertext too large");
    }
  } catch {
    return apiError(400, "invalid envelope encoding");
  }
  const db = getDb();
  if (!db) return apiError(503, "Inbox database unavailable");

  const existing = await db.query.inboxAnnouncements.findFirst({
    where: or(
      and(
        eq(schema.inboxAnnouncements.network, body.network),
        eq(schema.inboxAnnouncements.creationSignature, body.creationSignature),
      ),
      and(
        eq(schema.inboxAnnouncements.network, body.network),
        eq(schema.inboxAnnouncements.claimPda, body.claimPda),
      ),
    ),
    columns: { id: true },
  });
  if (existing) return apiError(409, "announcement already exists for this claim");

  const claim = await fetchClaimFromChain(body.claimPda);
  if (!claim) return apiError(422, "active claim not found on chain");
  if (Number(claim.account.expiresAt) <= Math.floor(Date.now() / 1000)) {
    return apiError(422, "claim is expired");
  }
  const isSol = claim.account.assetMint.toBase58() === "11111111111111111111111111111111";
  const minimum = isSol
    ? e.INBOX_ANNOUNCEMENT_MIN_SOL_LAMPORTS
    : e.INBOX_ANNOUNCEMENT_MIN_TOKEN_RAW;
  if (claim.account.amount < minimum) return apiError(422, "claim amount is below the minimum");

  const tx = await getConnection().getTransaction(body.creationSignature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });
  if (!tx?.meta || tx.meta.err) return apiError(422, "creation transaction not found or failed");
  if (!tx.transaction.message.staticAccountKeys.some((key) => key.equals(programId()))) {
    return apiError(422, "configured claim program was not invoked");
  }
  const created = parseEventLogs(
    logsScopedToProgram(tx.meta.logMessages ?? [], programId().toBase58()),
  ).find(
    (event) =>
      event.kind === "created" &&
      event.claim === body.claimPda &&
      event.amount === claim.account.amount &&
      event.bearerPubkey === claim.account.bearerPubkey.toBase58(),
  );
  if (!created) return apiError(422, "transaction did not create the referenced claim");

  const id = crypto.randomUUID();
  try {
    await db.insert(schema.inboxAnnouncements).values({
      id,
      version: 1,
      network: body.network,
      programId: programId().toBase58(),
      claimPda: body.claimPda,
      creationSignature: body.creationSignature,
      ephemeralPublicKey: body.ephemeralPublicKey,
      viewTag: body.viewTag,
      nonce: body.nonce,
      ciphertext: body.ciphertext,
      keyVersion: body.keyVersion,
      verifiedSlot: BigInt(tx.slot),
    });
  } catch (error) {
    if (error instanceof Error && /duplicate|unique/i.test(error.message)) {
      return apiError(409, "announcement already exists for this claim");
    }
    throw error;
  }
  return json({ posted: true, id }, 201);
});

export const GET = withApiGuard("inbox-announcement-feed", 120, async (req) => {
  const db = getDb();
  if (!db) return apiError(503, "Inbox database unavailable");
  const e = env();
  const url = new URL(req.url);
  const requestedLimit = Number(url.searchParams.get("limit") ?? e.INBOX_ANNOUNCEMENT_PAGE_SIZE);
  const limit = Number.isInteger(requestedLimit)
    ? Math.max(1, Math.min(requestedLimit, e.INBOX_ANNOUNCEMENT_PAGE_SIZE))
    : e.INBOX_ANNOUNCEMENT_PAGE_SIZE;
  const rawCursor = url.searchParams.get("cursor");
  const cursor = rawCursor ? decodeCursor(rawCursor) : null;
  if (rawCursor && !cursor) return apiError(400, "invalid cursor");
  const cursorWhere = cursor
    ? or(
        lt(schema.inboxAnnouncements.createdAt, new Date(cursor.createdAt)),
        and(
          eq(schema.inboxAnnouncements.createdAt, new Date(cursor.createdAt)),
          lt(schema.inboxAnnouncements.id, cursor.id),
        ),
      )
    : undefined;
  const rows = await db.query.inboxAnnouncements.findMany({
    where: and(eq(schema.inboxAnnouncements.network, e.NEXT_PUBLIC_SOLANA_NETWORK), cursorWhere),
    orderBy: [desc(schema.inboxAnnouncements.createdAt), desc(schema.inboxAnnouncements.id)],
    limit: limit + 1,
    columns: {
      id: true,
      version: true,
      network: true,
      claimPda: true,
      creationSignature: true,
      ephemeralPublicKey: true,
      viewTag: true,
      nonce: true,
      ciphertext: true,
      keyVersion: true,
      createdAt: true,
    },
  });
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return json({
    announcements: page.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    nextCursor:
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id })
        : null,
  });
});
