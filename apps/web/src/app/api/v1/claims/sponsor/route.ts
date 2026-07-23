import { Transaction } from "@solana/web3.js";
import { z } from "zod";
import { solanaAddress } from "@ghost-links/shared";
import { apiError, json, parseBody, withApiGuard } from "@/lib/api";
import { env } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import {
  relayerKeypair,
  simulateWithinBudget,
  verifyClaimTemplate,
} from "@/lib/relayer";
import { fetchClaimFromChain, getConnection } from "@/lib/solana";

const sponsorRequest = z.strictObject({
  publicId: solanaAddress,
  /** base64 serialized legacy transaction, fee payer = relayer, unsigned. */
  transaction: z.string().max(4096),
});

export const POST = withApiGuard("claims-sponsor", 10, async (req) => {
  const e = env();
  if (!e.ENABLE_SPONSORED_CLAIMS) return apiError(404, "sponsored claims are disabled");
  const relayer = relayerKeypair();
  if (!relayer) return apiError(503, "relayer unavailable");

  const body = await parseBody(req, sponsorRequest);
  if (!body.ok) return body.response;
  const { publicId, transaction } = body.data;

  // Per-IP and per-claim limits on top of the route-level guard.
  const ip = clientIp(req);
  const perIp = await rateLimit(`sponsor-ip:${ip}`, e.RELAYER_PER_IP_PER_HOUR, 3600);
  if (!perIp.available) return apiError(503, "sponsorship temporarily unavailable");
  if (!perIp.allowed) return apiError(429, "sponsorship limit reached for this address");
  const perClaim = await rateLimit(`sponsor-claim:${publicId}`, e.RELAYER_PER_CLAIM_ATTEMPTS, 3600);
  if (!perClaim.available) return apiError(503, "sponsorship temporarily unavailable");
  if (!perClaim.allowed) return apiError(429, "too many attempts for this claim");

  // The claim must be live (settled claims are closed on-chain) and not
  // expired before we spend anything on it.
  const chain = await fetchClaimFromChain(publicId);
  if (!chain) return apiError(404, "claim not found or already settled");
  if (Number(chain.account.expiresAt) * 1000 < Date.now()) {
    return apiError(409, "claim has expired");
  }

  let tx: Transaction;
  try {
    tx = Transaction.from(Buffer.from(transaction, "base64"));
  } catch {
    return apiError(400, "malformed transaction");
  }

  // Strict allowlisted template — the relayer never signs anything else.
  tx.feePayer = tx.feePayer ?? relayer.publicKey;
  const check = verifyClaimTemplate(tx, publicId, relayer.publicKey);
  if (!check.ok) return apiError(400, `transaction rejected: ${check.reason}`);

  // Fresh blockhash under our control, then simulate within hard budgets.
  const { blockhash, lastValidBlockHeight } =
    await getConnection().getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;

  const sim = await simulateWithinBudget(tx);
  if (!sim.ok) return apiError(422, `refused: ${sim.reason}`);

  const fee = await getConnection().getFeeForMessage(tx.compileMessage());
  if (fee.value !== null && fee.value > e.RELAYER_MAX_FEE_LAMPORTS) {
    return apiError(422, "refused: network fee above relayer cap");
  }

  tx.sign(relayer);
  const signature = await getConnection().sendRawTransaction(tx.serialize(), {
    skipPreflight: false,
    maxRetries: 3,
  });
  return json({ signature });
});
