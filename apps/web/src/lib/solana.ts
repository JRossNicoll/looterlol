import { Connection, PublicKey } from "@solana/web3.js";
import { decodeGhostClaim, type GhostClaimAccount } from "@ghost-links/sdk";
import { env } from "./env";

let connection: Connection | null = null;

export function getConnection(): Connection {
  if (!connection) {
    connection = new Connection(env().NEXT_PUBLIC_SOLANA_RPC_URL, {
      commitment: "confirmed",
      wsEndpoint: env().SOLANA_WS_URL || undefined,
    });
  }
  return connection;
}

export function programId(): PublicKey {
  return new PublicKey(env().NEXT_PUBLIC_GHOST_LINKS_PROGRAM_ID);
}

export interface LiveClaim {
  account: GhostClaimAccount;
  pda: PublicKey;
}

/**
 * Reads a claim account straight from chain. A live account means the claim
 * is unsettled ("created"); settled claims are CLOSED on-chain (rent
 * returned to the creator), so their history lives in the indexer database.
 * Returns null when the account does not exist.
 */
export async function fetchClaimFromChain(pdaAddress: string): Promise<LiveClaim | null> {
  let pda: PublicKey;
  try {
    pda = new PublicKey(pdaAddress);
  } catch {
    return null;
  }
  const info = await getConnection().getAccountInfo(pda);
  if (!info) return null;
  if (!info.owner.equals(programId())) return null;
  return { account: decodeGhostClaim(info.data), pda };
}

/**
 * Server-side verification for /claims/register: the client's registration
 * payload is only accepted if it matches the actual on-chain account. Client
 * values are never trusted.
 */
export async function verifyRegistration(payload: {
  publicId: string;
  bearerPubkey: string;
  creator: string;
  assetMint: string;
  amountRaw: string;
  expiresAt: number;
}): Promise<{ ok: true; claim: LiveClaim } | { ok: false; reason: string }> {
  const claim = await fetchClaimFromChain(payload.publicId);
  if (!claim) return { ok: false, reason: "claim account not found on chain" };
  const a = claim.account;
  if (a.bearerPubkey.toBase58() !== payload.bearerPubkey) {
    return { ok: false, reason: "bearer key mismatch" };
  }
  if (a.creator.toBase58() !== payload.creator) return { ok: false, reason: "creator mismatch" };
  if (a.assetMint.toBase58() !== payload.assetMint) return { ok: false, reason: "mint mismatch" };
  if (a.amount.toString() !== payload.amountRaw) return { ok: false, reason: "amount mismatch" };
  if (Number(a.expiresAt) !== payload.expiresAt) return { ok: false, reason: "expiry mismatch" };
  return { ok: true, claim };
}

export function explorerTxUrl(signature: string): string {
  const e = env();
  const cluster =
    e.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet-beta"
      ? ""
      : e.NEXT_PUBLIC_SOLANA_NETWORK === "devnet"
        ? "?cluster=devnet"
        : "?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899";
  return `${e.NEXT_PUBLIC_EXPLORER_URL}/tx/${signature}${cluster}`;
}
