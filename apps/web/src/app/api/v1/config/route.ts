import type { PublicConfigResponse } from "@ghost-links/shared";
import { env } from "@/lib/env";
import { json, withApiGuard } from "@/lib/api";
import { relayerKeypair } from "@/lib/relayer";
import { getConnection } from "@/lib/solana";
import { logger } from "@/lib/logger";

export const GET = withApiGuard("config", 120, async () => {
  const e = env();

  // The genesis hash is only needed by the Inbox feature, and the RPC probe
  // doubles as a health check. Fetching it must never take down the whole
  // public config (which the create/claim/dashboard pages all depend on): if
  // the RPC is unreachable, degrade instead of 500-ing, and report the
  // degraded state explicitly rather than pretending everything is healthy.
  let genesisHash = "";
  let rpcHealthy = false;
  try {
    genesisHash = await getConnection().getGenesisHash();
    rpcHealthy = true;
  } catch (error) {
    logger.warn({ err: String(error) }, "config: Solana RPC unreachable (degraded)");
  }

  const body: PublicConfigResponse & {
    relayerPubkey: string | null;
    genesisHash: string;
    rpcHealthy: boolean;
    availability: "ok" | "degraded";
  } = {
    network: e.NEXT_PUBLIC_SOLANA_NETWORK,
    programId: e.NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID,
    protocolFeeBps: e.GHOST_LINK_PROTOCOL_FEE_BPS,
    feeRecipient: e.GHOST_LINK_FEE_RECIPIENT || null,
    minSolLamports: e.GHOST_LINK_MIN_SOL_LAMPORTS.toString(),
    maxSolLamports: e.GHOST_LINK_MAX_SOL_LAMPORTS.toString(),
    maxClaimLifetimeSeconds: e.GHOST_LINK_MAX_CLAIM_LIFETIME_SECONDS,
    sponsoredClaimsEnabled: e.ENABLE_SPONSORED_CLAIMS,
    explorerUrl: e.NEXT_PUBLIC_EXPLORER_URL,
    relayerPubkey: e.ENABLE_SPONSORED_CLAIMS
      ? (relayerKeypair()?.publicKey.toBase58() ?? null)
      : null,
    genesisHash,
    rpcHealthy,
    availability: rpcHealthy ? "ok" : "degraded",
  };
  return json(body);
});
