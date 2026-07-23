import { PublicKey } from "@solana/web3.js";
import { toBase64Url } from "@ghost-links/shared";
import { apiError, json, withApiGuard } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { networkGenesisHash, nonceHash } from "@/lib/inbox/server-auth";

export const GET = withApiGuard("inbox-challenge", 20, async (req) => {
  const url = new URL(req.url);
  const ownerWallet = url.searchParams.get("ownerWallet") ?? "";
  let owner: PublicKey;
  try {
    owner = new PublicKey(ownerWallet);
  } catch {
    return apiError(400, "invalid owner wallet");
  }
  const db = getDb();
  if (!db) return apiError(503, "Inbox database unavailable");

  const e = env();
  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + e.INBOX_REGISTRATION_CHALLENGE_SECONDS;
  const nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  await db.insert(schema.inboxRegistrationNonces).values({
    nonceHash: nonceHash(nonce),
    ownerWallet: owner.toBase58(),
    network: e.NEXT_PUBLIC_SOLANA_NETWORK,
    issuedAt: new Date(issuedAt * 1000),
    expiresAt: new Date(expiresAt * 1000),
  });
  return json({
    nonce,
    issuedAt,
    expiresAt,
    network: e.NEXT_PUBLIC_SOLANA_NETWORK,
    genesisHash: await networkGenesisHash(),
    appOrigin: e.NEXT_PUBLIC_APP_URL,
  });
});
