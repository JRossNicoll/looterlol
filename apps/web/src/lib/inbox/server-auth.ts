import "server-only";

import { and, eq, gt, isNull } from "drizzle-orm";
import { PublicKey } from "@solana/web3.js";
import { sha256 } from "@noble/hashes/sha256";
import { fromBase64Url, toBase64Url } from "@ghost-links/shared";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { getConnection } from "@/lib/solana";
import { normalizeInboxHandle } from "./handles";
import {
  registrationMessage,
  validateRegistrationWindow,
  verifyRegistrationSignature,
} from "./registration";
import type { InboxRegistrationRequest } from "./api-schemas";

export interface VerifiedInboxAuthorization {
  body: InboxRegistrationRequest;
  normalizedHandle: string;
  message: Uint8Array;
  messageHash: string;
}

export async function networkGenesisHash(): Promise<string> {
  return getConnection().getGenesisHash();
}

export function nonceHash(nonce: string): string {
  return toBase64Url(sha256(new TextEncoder().encode(nonce)));
}

export async function verifyInboxAuthorization(
  body: InboxRegistrationRequest,
  domain?: string,
): Promise<VerifiedInboxAuthorization> {
  const e = env();
  if (body.network !== e.NEXT_PUBLIC_SOLANA_NETWORK) throw new Error("network mismatch");
  const normalizedHandle = normalizeInboxHandle(body.handle);
  if (normalizedHandle !== body.handle) throw new Error("handle is not normalized");
  validateRegistrationWindow(
    body.issuedAt,
    body.expiresAt,
    Math.floor(Date.now() / 1000),
    e.INBOX_REGISTRATION_CHALLENGE_SECONDS,
  );
  if (fromBase64Url(body.publicEncryptionKey).length !== 32) {
    throw new Error("invalid Inbox public key");
  }
  let owner: PublicKey;
  try {
    owner = new PublicKey(body.ownerWallet);
  } catch {
    throw new Error("invalid owner wallet");
  }
  const fields = {
    genesisHash: await networkGenesisHash(),
    appOrigin: e.NEXT_PUBLIC_APP_URL,
    handle: normalizedHandle,
    ownerWallet: owner.toBase58(),
    publicEncryptionKey: body.publicEncryptionKey,
    keyVersion: body.keyVersion,
    nonce: body.nonce,
    issuedAt: body.issuedAt,
    expiresAt: body.expiresAt,
  };
  const message = registrationMessage(fields, domain);
  const signature = fromBase64Url(body.signature);
  if (
    !verifyRegistrationSignature(fields, signature, owner.toBytes(), domain)
  ) {
    throw new Error("invalid wallet signature");
  }
  return {
    body,
    normalizedHandle,
    message,
    messageHash: toBase64Url(sha256(message)),
  };
}

/** Atomically consumes a challenge after its wallet signature has verified. */
export async function consumeInboxNonce(auth: VerifiedInboxAuthorization): Promise<void> {
  const db = getDb();
  if (!db) throw new Error("Inbox database is unavailable");
  const now = new Date();
  const rows = await db
    .update(schema.inboxRegistrationNonces)
    .set({ consumedAt: now })
    .where(
      and(
        eq(schema.inboxRegistrationNonces.nonceHash, nonceHash(auth.body.nonce)),
        eq(schema.inboxRegistrationNonces.ownerWallet, auth.body.ownerWallet),
        eq(schema.inboxRegistrationNonces.network, auth.body.network),
        eq(schema.inboxRegistrationNonces.issuedAt, new Date(auth.body.issuedAt * 1000)),
        eq(schema.inboxRegistrationNonces.expiresAt, new Date(auth.body.expiresAt * 1000)),
        isNull(schema.inboxRegistrationNonces.consumedAt),
        gt(schema.inboxRegistrationNonces.expiresAt, now),
      ),
    )
    .returning({ nonceHash: schema.inboxRegistrationNonces.nonceHash });
  if (rows.length !== 1) throw new Error("challenge is invalid, expired, or already used");
}
